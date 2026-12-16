from io import StringIO

import pytest
from django.core.management import CommandError, call_command

from api import providers
from api.management.commands.smoke_trip import problems
from domain.corridor import MAX_POINTS, corridor_grid
from domain.geo import LatLon, offset_point
from domain.tests.routes import START, east
from providers.tomtom import Place
from trips.tests.fakes import FakeTomTom, FakeWeather, calm

CHICAGO = [Place("Chicago, IL", 41.88, -87.63)]


def long_route(north_mi):
    """long_route is 900 mi due east, 15 h of driving, so it needs rest stops."""
    return east(900, start=offset_point(START, 0, north_mi))


LONG_ROUTES = [long_route(0), long_route(60), long_route(120)]


@pytest.fixture
def live(monkeypatch, settings):
    settings.TOMTOM_API_KEY = "test-key"
    routing = FakeTomTom(LONG_ROUTES, places=CHICAGO)
    monkeypatch.setattr(providers, "tomtom_client", lambda: routing)
    monkeypatch.setattr(providers, "weather_client", lambda: FakeWeather(calm))
    return routing


def test_smoke_trip_plans_chicago_to_denver_and_reports_it(live):
    out = StringIO()

    call_command("smoke_trip", stdout=out)

    stops, load_lb, _, _ = live.calls[0]
    assert stops == (LatLon(41.8781, -87.6298), LatLon(39.7392, -104.9903))
    assert load_lb == 42_000
    report = out.getvalue()
    assert "Chicago, IL" in report
    assert "Route 1" in report and "Route 3" in report
    assert "Recommended: route 1" in report
    grid = corridor_grid(LONG_ROUTES)
    assert f"Corridor grid: {len(grid.points)} points every {grid.spacing_mi:.1f} mi" in report
    assert "Smoke trip passed" in report


def test_smoke_trip_needs_a_tomtom_key(settings):
    settings.TOMTOM_API_KEY = ""

    with pytest.raises(CommandError, match="TOMTOM_API_KEY"):
        call_command("smoke_trip", stdout=StringIO())


def test_smoke_trip_fails_when_the_plan_falls_short(live, monkeypatch):
    short = FakeTomTom([long_route(0)], places=CHICAGO)
    monkeypatch.setattr(providers, "tomtom_client", lambda: short)

    with pytest.raises(CommandError, match="expected 3 routes, got 1"):
        call_command("smoke_trip", stdout=StringIO())


# ── Checks ──


def route(checkpoints=2, rest_stops=1):
    return {"checkpoints": [{}] * checkpoints, "rest_stops": [{}] * rest_stops}


def grid(points=100):
    return {"spacing_mi": 20, "points": [[-100, 40]] * points}


def test_a_full_plan_has_no_problems():
    plan = {
        "routes": [route(), route(), route()],
        "recommendation": {"route_index": 1},
        "corridor_grid": grid(),
    }

    assert problems(plan) == []


def test_problems_name_what_is_missing():
    plan = {
        "routes": [route(checkpoints=1), route(rest_stops=0)],
        "recommendation": {"route_index": 5},
        "corridor_grid": grid(points=0),
    }

    assert problems(plan) == [
        "expected 3 routes, got 2",
        "route 1 has fewer than 2 checkpoints",
        "route 2 has no rest stops",
        "recommendation points at no route",
        f"corridor grid has 0 points, expected 1 to {MAX_POINTS}",
    ]


def test_a_corridor_grid_over_the_cap_is_a_problem():
    plan = {
        "routes": [route(), route(), route()],
        "recommendation": {"route_index": 0},
        "corridor_grid": grid(points=MAX_POINTS + 1),
    }

    assert problems(plan) == [
        f"corridor grid has {MAX_POINTS + 1} points, expected 1 to {MAX_POINTS}"
    ]
