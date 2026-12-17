"""TomTom client: US place suggestions and truck routes with per-point distance and driving time.

TomTom's terms (clause 11.4) allow no shared server cache of its results, so nothing here is cached.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote

import httpx

from domain.geo import METERS_PER_MILE, LatLon
from domain.route import Anchor, Route, build_route
from domain.truck import EMPTY_TRUCK_LB
from providers.errors import NoRouteFound, ProviderError, ProviderRefused

TOMTOM_URL = "https://api.tomtom.com"
KG_PER_LB = 0.45359237
SUGGEST_TIMEOUT_S = 5
ROUTE_TIMEOUT_S = 25
NOW_MARGIN = timedelta(minutes=1)
DESCRIPTION_MAX_CHARS = 200
# Route errors that mean the places can't be joined, not that the request was wrong.
_NO_ROUTE_CODES = {"NO_ROUTE_FOUND", "MAP_MATCHING_FAILURE"}
# Words that look like part of a request URL: a scheme, TomTom's host, a query string or a path.
_URL = re.compile(r"\S*(?://|tomtom\.com|\?\S*=)\S*|(?<!\S)/\S*/\S*")


@dataclass(frozen=True, slots=True)
class Place:
    """Place is a suggestion the user can pick as origin or destination."""

    label: str  # e.g. "Chicago, IL"
    lat: float
    lon: float


class TomTomClient:
    """TomTomClient calls TomTom's Search (Orbis) and Routing (v1, the API with truck mode) APIs."""

    def __init__(self, api_key: str, http: httpx.Client):
        self._key = api_key
        self._http = http

    def suggest(self, query: str, limit: int = 5) -> list[Place]:
        """suggest returns US places matching partly typed text, best first."""
        params = {
            "apiVersion": 1,
            "typeahead": "true",
            "limit": limit,
            "countrySet": "US",
            "idxSet": "Geo,PAD,Addr,Str",
        }
        path = f"/maps/orbis/places/search/{quote(query, safe='')}.json"
        return parse_places(self._get(path, params, SUGGEST_TIMEOUT_S))

    def truck_routes(
        self, stops: Sequence[LatLon], load_lb: float, departure: datetime, alternatives: int
    ) -> list[Route]:
        """truck_routes routes a commercial truck carrying `load_lb` through `stops` in order.

        TomTom returns the best route first, then up to `alternatives` others.
        """
        locations = ":".join(f"{stop.lat:.6f},{stop.lon:.6f}" for stop in stops)
        params = {
            "travelMode": "truck",
            # TomTom weighs the whole truck, so the empty truck is added; risk uses the load alone.
            "vehicleWeight": round((load_lb + EMPTY_TRUCK_LB) * KG_PER_LB),
            "vehicleCommercial": "true",
            "maxAlternatives": alternatives,
            "instructionsType": "coded",
            "routeRepresentation": "polyline",
            "computeTravelTimeFor": "none",
            "departAt": _depart_at(departure),
        }
        path = f"/routing/1/calculateRoute/{locations}/json"
        return parse_routes(self._get(path, params, ROUTE_TIMEOUT_S))

    def _get(self, path: str, params: dict[str, Any], timeout: float) -> Any:
        try:
            response = self._http.get(
                f"{TOMTOM_URL}{path}", params={**params, "key": self._key}, timeout=timeout
            )
        except httpx.HTTPError as error:
            # `from None` keeps the request URL, and so the key, out of tracebacks.
            raise ProviderError(f"TomTom request failed ({type(error).__name__})") from None
        if response.status_code == 429:
            raise ProviderRefused("TomTom refused the request (rate limit or quota)")
        payload = _json(response)
        if response.status_code == 400 and _error_code(payload) in _NO_ROUTE_CODES:
            raise NoRouteFound("TomTom found no truck route between these places")
        if response.status_code != 200:
            description = _error_description(payload, self._key)
            suffix = f": {description}" if description else ""
            raise ProviderError(f"TomTom answered HTTP {response.status_code}{suffix}")
        return payload


def parse_places(payload: Any) -> list[Place]:
    """parse_places reads search results, skipping any without a label or position."""
    try:
        places = []
        for result in payload["results"]:
            label = result.get("address", {}).get("freeformAddress")
            position = result.get("position")
            if label and position:
                places.append(Place(label, float(position["lat"]), float(position["lon"])))
        return places
    except (KeyError, TypeError, ValueError, AttributeError):
        raise ProviderError("TomTom sent an unexpected search response") from None


def parse_routes(payload: Any) -> list[Route]:
    """parse_routes reads every route, pinning its guidance instructions' distance and time."""
    try:
        return [_parse_route(raw) for raw in payload["routes"]]
    except (KeyError, TypeError, ValueError, AttributeError):
        raise ProviderError("TomTom sent an unexpected route response") from None


def _parse_route(raw: dict[str, Any]) -> Route:
    # Legs share their joining point, and instruction point indexes count it twice too.
    coords = [
        LatLon(float(point["latitude"]), float(point["longitude"]))
        for leg in raw["legs"]
        for point in leg["points"]
    ]
    summary = raw["summary"]
    # The summary comes first so its totals win over an arrival instruction at the same point.
    anchors = [
        Anchor(
            len(coords) - 1,
            summary["lengthInMeters"] / METERS_PER_MILE,
            summary["travelTimeInSeconds"],
        )
    ]
    anchors += [
        Anchor(
            item["pointIndex"],
            item["routeOffsetInMeters"] / METERS_PER_MILE,
            item["travelTimeInSeconds"],
        )
        for item in raw.get("guidance", {}).get("instructions", [])
    ]
    return build_route(coords, anchors)


def _depart_at(departure: datetime) -> str:
    # TomTom rejects past departures; a time a moment ahead could be past when TomTom reads it.
    if departure <= datetime.now(UTC) + NOW_MARGIN:
        return "now"
    return departure.astimezone(UTC).isoformat(timespec="seconds")


def _json(response: httpx.Response) -> Any:
    try:
        return response.json()
    except ValueError:
        return None


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _error_code(payload: Any) -> str | None:
    code = _dict(_dict(payload).get("detailedError")).get("code")
    return code if isinstance(code, str) else None


def _error_description(payload: Any, key: str) -> str | None:
    """_error_description is TomTom's own short reason for an error, safe to log."""
    body = _dict(payload)
    detail = _dict(body.get("detailedError"))
    candidates = (
        detail.get("message"),
        body.get("errorText"),  # Search only
        _dict(body.get("error")).get("description"),  # older services
        detail.get("code"),
    )
    text = next((" ".join(c.split()) for c in candidates if isinstance(c, str) and c.strip()), "")
    if key:
        # An error text may echo the request, whose URL carries the key.
        text = text.replace(key, "<key>")
    text = _URL.sub("<url>", text)
    if len(text) > DESCRIPTION_MAX_CHARS:
        text = text[: DESCRIPTION_MAX_CHARS - 1] + "…"
    return text or None
