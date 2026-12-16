"""Fake providers for trip planning tests, built on recorded fixtures."""

import json
from pathlib import Path

from domain.geo import LatLon
from providers.tomtom import parse_routes

FIXTURES = Path(__file__).resolve().parents[2] / "providers" / "tests" / "fixtures"
DENVER, COLORADO_SPRINGS = LatLon(39.7392, -104.9903), LatLon(38.8339, -104.8214)


def fixture_routes(name):
    """fixture_routes parses a recorded TomTom route response."""
    return parse_routes(json.loads((FIXTURES / name).read_text(encoding="utf-8")))


# Real routes: 0 and 1 run within a mile of each other; 2 and the waypoint route are distinct.
TOMTOM = fixture_routes("tomtom_routes_denver_colorado_springs.json")
VIA = fixture_routes("tomtom_route_via_waypoint.json")[0]


class FakeRouting:
    """FakeRouting answers direct requests with `direct` and waypoint requests from `detours`."""

    def __init__(self, direct, detours=None):
        self.direct = direct
        self.detours = detours or {}
        self.calls = []

    def truck_routes(self, stops, load_lb, departure, alternatives):
        self.calls.append((tuple(stops), load_lb, departure, alternatives))
        answer = self.direct if len(stops) == 2 else self.detours.get(_key(stops[1]), [])
        if isinstance(answer, Exception):
            raise answer
        return list(answer)


def detour(waypoint, answer):
    """detour maps a waypoint to FakeRouting's answer for routes through it."""
    return _key(waypoint), answer


def _key(point):
    return round(point.lat, 6), round(point.lon, 6)
