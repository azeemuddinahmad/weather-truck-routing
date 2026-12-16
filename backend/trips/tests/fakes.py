"""Fake providers for trip planning tests, built on recorded fixtures."""

from datetime import UTC, datetime

from providers.open_meteo import Reading, WeatherLookup
from providers.tests.conftest import load_fixture
from providers.tomtom import parse_routes

# Real routes: 0 and 1 run within a mile of each other; 2 and the waypoint route are distinct.
TOMTOM = parse_routes(load_fixture("tomtom_routes_denver_colorado_springs.json"))
VIA = parse_routes(load_fixture("tomtom_route_via_waypoint.json"))[0]
DISTINCT = [TOMTOM[0], TOMTOM[2], VIA]
DEPARTURE = datetime(2026, 12, 17, 15, 0, tzinfo=UTC)


class FakeTomTom:
    """FakeTomTom routes with `direct` or, through a waypoint, `detours`, and suggests `places`.

    An Exception as an answer is raised instead.
    """

    def __init__(self, direct=(), detours=None, places=()):
        self.direct = direct
        self.detours = detours or {}
        self.places = places
        self.calls = []
        self.queries = []

    def suggest(self, query):
        self.queries.append(query)
        if isinstance(self.places, Exception):
            raise self.places
        return list(self.places)

    def truck_routes(self, stops, load_lb, departure, alternatives):
        self.calls.append((tuple(stops), load_lb, departure, alternatives))
        answer = self.direct if len(stops) == 2 else self.detours.get(_key(stops[1]), [])
        if isinstance(answer, Exception):
            raise answer
        return list(answer)


def detour(waypoint, answer):
    """detour maps a waypoint to FakeTomTom's answer for routes through it."""
    return _key(waypoint), answer


def _key(point):
    return round(point.lat, 6), round(point.lon, 6)


class FakeWeather:
    """FakeWeather answers each (position, ETA) with `reading_for` and returns fixed notices."""

    def __init__(self, reading_for, notices=()):
        self.reading_for = reading_for
        self.notices = tuple(notices)
        self.calls = []

    def readings(self, points):
        self.calls.append(list(points))
        return WeatherLookup(
            tuple(self.reading_for(point, eta) for point, eta in points), self.notices
        )


def calm(_point, _eta):
    """calm is weather with no risk anywhere."""
    return Reading(wind_mph=5, gust_mph=9, rain_in_hr=0, snow_in_hr=0)
