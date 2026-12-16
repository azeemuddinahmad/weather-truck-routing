import threading
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from django.core.cache import caches

from domain.geo import LatLon
from domain.risk import Forecast
from providers.open_meteo import (
    BATCH_SIZE,
    OpenMeteoClient,
    Reading,
    covering_hour,
    snap_to_lattice,
)
from providers.tests.conftest import load_fixture

# The fixture's hours: 2026-12-17 00:00 to 05:00 UTC, for two Colorado lattice points.
DAY = datetime(2026, 12, 17, tzinfo=UTC)
DENVER, COLORADO_SPRINGS = LatLon(39.7392, -104.9903), LatLon(38.8339, -104.8214)
TWO_POINTS = load_fixture("open_meteo_two_points.json")


@pytest.fixture
def cache():
    cache = caches["default"]
    cache.clear()
    yield cache
    cache.clear()


class FakeOpenMeteo:
    """FakeOpenMeteo answers forecast requests; `reply` may return a fixed body or build one."""

    def __init__(self, reply):
        self.reply = reply
        self.requests: list[httpx.Request] = []
        self._lock = threading.Lock()

    def handle(self, request):
        with self._lock:
            self.requests.append(request)
        answer = self.reply(request)
        if isinstance(answer, Exception):
            raise answer
        status, body = answer
        return httpx.Response(status, json=body)

    def client(self, cache):
        http = httpx.Client(transport=httpx.MockTransport(self.handle))
        return OpenMeteoClient(http, cache)


def fixture_reply(request):
    """fixture_reply answers with the recorded locations, as many as were asked for."""
    count = len(request.url.params["latitude"].split(","))
    return 200, TWO_POINTS[0] if count == 1 else TWO_POINTS[:count]


def steady_weather(request):
    """steady_weather answers any request with wind 10 mph and no rain or snow every hour."""
    params = request.url.params
    count = len(params["latitude"].split(","))
    start = datetime.strptime(params["start_hour"], "%Y-%m-%dT%H:%M").replace(tzinfo=UTC)
    end = datetime.strptime(params["end_hour"], "%Y-%m-%dT%H:%M").replace(tzinfo=UTC)
    hours = int((end - start) / timedelta(hours=1)) + 1
    times = [int((start + timedelta(hours=i)).timestamp()) for i in range(hours)]
    location = {
        "hourly": {
            "time": times,
            "wind_speed_10m": [10.0] * hours,
            "wind_gusts_10m": [15.0] * hours,
            "rain": [0.0] * hours,
            "showers": [0.0] * hours,
            "snowfall": [0.0] * hours,
        }
    }
    return 200, [location] * count if count > 1 else location


def at(hours, minutes=0, seconds=0):
    return DAY + timedelta(hours=hours, minutes=minutes, seconds=seconds)


# ── Hours and lattice ──


@pytest.mark.parametrize(
    ("eta", "hour"),
    [
        (at(14), at(14)),
        (at(14, seconds=1), at(15)),
        (at(13, 59, 59), at(14)),
        (at(13, 30) + timedelta(microseconds=1), at(14)),
        (at(23, 1), at(24)),
    ],
    ids=["on-the-hour", "just-after", "just-before", "microsecond", "next-day"],
)
def test_covering_hour_ends_the_hour_containing_the_eta(eta, hour):
    # Open-Meteo labels an hour's rain and snow totals by the hour's end.
    assert covering_hour(eta) == hour


def test_covering_hour_converts_other_time_zones_to_utc():
    eta = datetime(2026, 12, 17, 7, 30, tzinfo=UTC).astimezone()

    assert covering_hour(eta) == at(8)


@pytest.mark.parametrize(
    ("point", "snapped"),
    [
        (DENVER, LatLon(39.7, -105.0)),
        (LatLon(39.76, -104.84), LatLon(39.8, -104.8)),
        (LatLon(39.74, -104.86), LatLon(39.7, -104.9)),
        (LatLon(0.04, -0.04), LatLon(0.0, 0.0)),
    ],
)
def test_snap_to_lattice_rounds_to_a_tenth_of_a_degree(point, snapped):
    assert snap_to_lattice(point) == snapped


# ── Fetching ──


def test_readings_use_the_hour_covering_each_eta(cache):
    fake = FakeOpenMeteo(fixture_reply)

    lookup = fake.client(cache).readings(
        [(DENVER, at(1, 30)), (COLORADO_SPRINGS, at(3)), (DENVER, at(3, seconds=1))]
    )

    assert lookup.readings == (
        Reading(wind_mph=4.7, gust_mph=6.9, rain_in_hr=0.0, snow_in_hr=0.0),
        Reading(wind_mph=4.5, gust_mph=4.5, rain_in_hr=0.0, snow_in_hr=0.0),
        Reading(wind_mph=5.7, gust_mph=9.2, rain_in_hr=0.0, snow_in_hr=0.0),
    )
    assert lookup.notices == ()


def test_one_request_carries_every_location_in_imperial_units_and_utc(cache):
    fake = FakeOpenMeteo(fixture_reply)

    fake.client(cache).readings([(DENVER, at(1, 30)), (COLORADO_SPRINGS, at(3))])

    assert len(fake.requests) == 1
    params = fake.requests[0].url.params
    assert params["latitude"] == "39.7,38.8"
    assert params["longitude"] == "-105.0,-104.8"
    assert params["hourly"] == "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"
    assert params["wind_speed_unit"] == "mph"
    assert params["precipitation_unit"] == "inch"
    assert params["timeformat"] == "unixtime"
    assert params["timezone"] == "GMT"
    assert (params["start_hour"], params["end_hour"]) == ("2026-12-17T02:00", "2026-12-17T03:00")


def test_rain_counts_showers_too(cache):
    body = load_fixture("open_meteo_two_points.json")[0]
    body["hourly"]["rain"][2] = 0.05
    body["hourly"]["showers"][2] = 0.07

    lookup = FakeOpenMeteo(lambda _request: (200, body)).client(cache).readings([(DENVER, at(2))])

    assert lookup.readings[0].rain_in_hr == pytest.approx(0.12)


def test_points_sharing_a_lattice_cell_are_fetched_once(cache):
    fake = FakeOpenMeteo(steady_weather)
    near_denver = LatLon(39.71, -104.98)

    lookup = fake.client(cache).readings([(DENVER, at(2)), (near_denver, at(2))])

    assert fake.requests[0].url.params["latitude"] == "39.7"
    assert lookup.readings[0] == lookup.readings[1]


def test_many_locations_are_split_into_batches(cache):
    fake = FakeOpenMeteo(steady_weather)
    points = [(LatLon(30 + i * 0.1, -100), at(2)) for i in range(2 * BATCH_SIZE + 5)]

    lookup = fake.client(cache).readings(points)

    sizes = sorted(len(request.url.params["latitude"].split(",")) for request in fake.requests)
    assert sizes == [5, BATCH_SIZE, BATCH_SIZE]
    assert all(reading.wind_mph == 10 for reading in lookup.readings)


def test_a_single_location_response_is_an_object_not_a_list(cache):
    lookup = FakeOpenMeteo(steady_weather).client(cache).readings([(DENVER, at(5))])

    assert lookup.readings[0].wind_mph == 10


def test_missing_values_stay_missing(cache):
    body = load_fixture("open_meteo_two_points.json")[0]
    body["hourly"]["wind_speed_10m"][2] = None

    lookup = FakeOpenMeteo(lambda _request: (200, body)).client(cache).readings([(DENVER, at(2))])

    assert lookup.readings[0].wind_mph is None
    assert lookup.readings[0].forecast() == Forecast(None, 0.0, 0.0)


# ── Cache ──


def test_cached_hours_are_reused_without_a_request(cache):
    first = FakeOpenMeteo(fixture_reply)
    first.client(cache).readings([(DENVER, at(1)), (DENVER, at(4))])

    again = FakeOpenMeteo(fixture_reply)
    lookup = again.client(cache).readings([(DENVER, at(2, 15))])

    assert again.requests == []
    assert lookup.readings[0] == Reading(wind_mph=5.9, gust_mph=8.5, rain_in_hr=0.0, snow_in_hr=0.0)


def test_only_uncached_points_are_fetched(cache):
    FakeOpenMeteo(steady_weather).client(cache).readings([(DENVER, at(2))])
    fake = FakeOpenMeteo(steady_weather)

    fake.client(cache).readings([(DENVER, at(2)), (COLORADO_SPRINGS, at(2))])

    assert fake.requests[0].url.params["latitude"] == "38.8"


# ── Refusals and failures ──


def test_a_refusal_leaves_its_points_unknown_with_a_notice(cache):
    refused = FakeOpenMeteo(lambda _request: (429, load_fixture("open_meteo_429.json")))

    lookup = refused.client(cache).readings([(DENVER, at(2)), (COLORADO_SPRINGS, at(3))])

    assert lookup.readings == (None, None)
    assert lookup.notices == (
        "The weather service's rate limit was reached, so 2 checkpoints have Unknown weather.",
    )


def test_a_refusal_is_not_cached(cache):
    FakeOpenMeteo(lambda _request: (429, {})).client(cache).readings([(DENVER, at(2))])
    fake = FakeOpenMeteo(steady_weather)

    lookup = fake.client(cache).readings([(DENVER, at(2))])

    assert len(fake.requests) == 1
    assert lookup.readings[0].wind_mph == 10


@pytest.mark.parametrize(
    "reply",
    [
        lambda _request: (500, {}),
        lambda _request: (400, {"error": True, "reason": "bad"}),
        lambda _request: (200, {"unexpected": True}),
        lambda _request: (200, [{"hourly": {"time": []}}, {"hourly": {"time": []}}, {}]),
        lambda _request: httpx.ConnectTimeout("timed out"),
    ],
    ids=["server-error", "bad-request", "malformed", "wrong-count", "timeout"],
)
def test_a_failure_leaves_its_points_unknown_with_a_notice(cache, reply):
    lookup = (
        FakeOpenMeteo(reply).client(cache).readings([(DENVER, at(2)), (COLORADO_SPRINGS, at(3))])
    )

    assert lookup.readings == (None, None)
    assert lookup.notices == (
        "The weather service is unavailable, so 2 checkpoints have Unknown weather.",
    )


def test_only_the_failed_batch_is_unknown(cache):
    def refuse_the_small_batch(request):
        if len(request.url.params["latitude"].split(",")) < BATCH_SIZE:
            return 429, {}
        return steady_weather(request)

    points = [(LatLon(30 + i * 0.1, -100), at(2)) for i in range(BATCH_SIZE + 1)]

    lookup = FakeOpenMeteo(refuse_the_small_batch).client(cache).readings(points)

    assert sum(reading is None for reading in lookup.readings) == 1
    assert lookup.notices == (
        "The weather service's rate limit was reached, so 1 checkpoint has Unknown weather.",
    )


def test_no_points_need_no_request(cache):
    fake = FakeOpenMeteo(steady_weather)

    lookup = fake.client(cache).readings([])

    assert lookup.readings == ()
    assert fake.requests == []
