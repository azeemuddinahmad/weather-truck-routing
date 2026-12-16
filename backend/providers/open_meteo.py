"""Open-Meteo client: hourly checkpoint weather, batched, snapped to a lattice and cached.

The cache is Django's per-instance cache, so readings are reused within one server instance only.
"""

import math
from collections import Counter, defaultdict
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Any

import httpx
from django.core.cache.backends.base import BaseCache

from domain.geo import LatLon
from domain.risk import Forecast

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall")
# A tenth of a degree (about 7 mi) is finer than the forecast models, so snapping costs no detail.
LATTICE_DEG = 0.1
BATCH_SIZE = 50  # locations per request, keeping URLs short
MAX_PARALLEL = 4
TIMEOUT_S = 10
CACHE_SECONDS = 3600  # forecasts update about hourly
_HOUR = timedelta(hours=1)


@dataclass(frozen=True, slots=True)
class Reading:
    """Reading is one lattice point's forecast for one hour; None marks a missing value."""

    wind_mph: float | None  # sustained, at 10 m, at the hour's end
    gust_mph: float | None  # strongest in the hour; shown, never classified
    rain_in_hr: float | None  # rain plus showers over the hour
    snow_in_hr: float | None  # snowfall over the hour

    def forecast(self) -> Forecast:
        """forecast is the reading as the risk rules take it."""
        return Forecast(self.wind_mph, self.rain_in_hr, self.snow_in_hr)


@dataclass(frozen=True, slots=True)
class WeatherLookup:
    """WeatherLookup has one reading per requested point (None if unavailable) and notices."""

    readings: tuple[Reading | None, ...]
    notices: tuple[str, ...]


class _Outcome(StrEnum):
    REFUSED = "refused"
    FAILED = "failed"


_NOTICES = {
    _Outcome.REFUSED: "The weather service's rate limit was reached, so {} Unknown weather.",
    _Outcome.FAILED: "The weather service is unavailable, so {} Unknown weather.",
}

type _Key = tuple[LatLon, datetime]  # a lattice point and the hour it needs


def covering_hour(eta: datetime) -> datetime:
    """covering_hour is the end of the UTC hour containing `eta`, or `eta` if it's on the hour.

    Open-Meteo labels each hour's rain and snow totals by the hour's end.
    """
    eta = eta.astimezone(UTC)
    start = eta.replace(minute=0, second=0, microsecond=0)
    return start if start == eta else start + _HOUR


def snap_to_lattice(point: LatLon) -> LatLon:
    """snap_to_lattice moves a point to the nearest lattice node, so nearby points share a cache."""
    return LatLon(_snap(point.lat), _snap(point.lon))


class OpenMeteoClient:
    """OpenMeteoClient looks up the hourly forecast at many points in a few requests."""

    def __init__(self, http: httpx.Client, cache: BaseCache):
        self._http = http
        self._cache = cache

    def readings(self, points: Sequence[tuple[LatLon, datetime]]) -> WeatherLookup:
        """readings returns the forecast covering each (position, ETA).

        A refused or failed request leaves its points' readings None and adds a notice.
        """
        keys = [(snap_to_lattice(point), covering_hour(eta)) for point, eta in points]
        found = self._cached(set(keys))
        outcomes = self._fetch_missing({key for key in keys if key not in found}, found)

        counts = Counter(outcomes[key] for key in keys if key in outcomes)
        notices = tuple(
            _NOTICES[outcome].format(_checkpoints_have(counts[outcome]))
            for outcome in _Outcome
            if counts[outcome]
        )
        return WeatherLookup(tuple(found.get(key) for key in keys), notices)

    def _fetch_missing(
        self, missing: set[_Key], found: dict[_Key, Reading]
    ) -> dict[_Key, _Outcome]:
        """_fetch_missing adds fetched readings to `found` and returns the keys that failed."""
        outcomes: dict[_Key, _Outcome] = {}
        batches = _batches(missing)
        if not batches:
            return outcomes
        with ThreadPoolExecutor(max_workers=min(MAX_PARALLEL, len(batches))) as pool:
            for batch, result in zip(batches, pool.map(self._fetch, batches), strict=True):
                if isinstance(result, _Outcome):
                    outcomes.update(dict.fromkeys(_needed(batch), result))
                else:
                    self._store(result)
                    found.update(result)
        return outcomes

    def _cached(self, keys: set[_Key]) -> dict[_Key, Reading]:
        by_name = {_cache_name(key): key for key in keys}
        return {by_name[name]: reading for name, reading in self._cache.get_many(by_name).items()}

    def _store(self, readings: dict[_Key, Reading]) -> None:
        self._cache.set_many(
            {_cache_name(key): reading for key, reading in readings.items()}, CACHE_SECONDS
        )

    def _fetch(self, batch: list[tuple[LatLon, list[datetime]]]) -> dict[_Key, Reading] | _Outcome:
        locations = [location for location, _ in batch]
        hours = [hour for _, needed in batch for hour in needed]
        params = {
            "latitude": ",".join(f"{location.lat:.1f}" for location in locations),
            "longitude": ",".join(f"{location.lon:.1f}" for location in locations),
            "hourly": ",".join(HOURLY),
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timeformat": "unixtime",
            "timezone": "GMT",
            "start_hour": _hour_param(min(hours)),
            "end_hour": _hour_param(max(hours)),
        }
        try:
            response = self._http.get(OPEN_METEO_URL, params=params, timeout=TIMEOUT_S)
        except httpx.HTTPError:
            return _Outcome.FAILED
        if response.status_code == 429:
            return _Outcome.REFUSED
        if response.status_code != 200:
            return _Outcome.FAILED
        try:
            return _parse(response.json(), locations)
        except (KeyError, TypeError, ValueError, IndexError):
            return _Outcome.FAILED


def _batches(missing: set[_Key]) -> list[list[tuple[LatLon, list[datetime]]]]:
    # Locations sorted by the first hour they need keep each batch's hour window short.
    hours_by_location: dict[LatLon, list[datetime]] = defaultdict(list)
    for location, hour in missing:
        hours_by_location[location].append(hour)
    ordered = sorted(
        ((location, sorted(hours)) for location, hours in hours_by_location.items()),
        key=lambda item: (item[1][0], item[0]),
    )
    return [ordered[i : i + BATCH_SIZE] for i in range(0, len(ordered), BATCH_SIZE)]


def _needed(batch: list[tuple[LatLon, list[datetime]]]) -> list[_Key]:
    return [(location, hour) for location, hours in batch for hour in hours]


def _parse(payload: Any, locations: list[LatLon]) -> dict[_Key, Reading]:
    # A single location comes back as an object, several as a list in request order.
    entries = payload if isinstance(payload, list) else [payload]
    if len(entries) != len(locations):
        raise ValueError(f"expected {len(locations)} locations, got {len(entries)}")
    readings = {}
    for location, entry in zip(locations, entries, strict=True):
        hourly = entry["hourly"]
        for i, timestamp in enumerate(hourly["time"]):
            hour = datetime.fromtimestamp(timestamp, UTC)
            rain, showers = hourly["rain"][i], hourly["showers"][i]
            readings[(location, hour)] = Reading(
                wind_mph=hourly["wind_speed_10m"][i],
                gust_mph=hourly["wind_gusts_10m"][i],
                rain_in_hr=None if rain is None or showers is None else rain + showers,
                snow_in_hr=hourly["snowfall"][i],
            )
    return readings


def _snap(degrees: float) -> float:
    return round(math.floor(degrees / LATTICE_DEG + 0.5) * LATTICE_DEG, 1)


def _hour_param(hour: datetime) -> str:
    return hour.strftime("%Y-%m-%dT%H:%M")


def _cache_name(key: _Key) -> str:
    location, hour = key
    return f"open-meteo:{location.lat:.1f}:{location.lon:.1f}:{int(hour.timestamp())}"


def _checkpoints_have(count: int) -> str:
    return "1 checkpoint has" if count == 1 else f"{count} checkpoints have"
