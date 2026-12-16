from io import StringIO

import pytest
from django.core.management import CommandError, call_command

from api import providers
from api.management.commands.smoke_trip import problems
from api.tests.conftest import FakeSearch
from domain.geo import METERS_PER_MILE, LatLon, offset_point
from domain.route import Anchor, build_route
from domain.schedule import HOUR
from providers.tomtom import Place
from trips.tests.fakes import FakeRouting, FakeWeather, calm


def long_route(north_mi):
    """long_route is 900 mi due east, 15 h of driving, so it needs rest stops."""
    start = offset_point(LatLon(40, -100), 0, north_mi)
    return build_route(
        [start, offset_point(start, 90, 900)], [Anchor(1, 900 * METERS_PER_MILE, 15 * HOUR)]
    )


@pytest.fixture
def live(monkeypatch, settings):
    settings.TOMTOM_API_KEY = "test-key"
    routing = FakeRouting([long_route(0), long_route(60), long_route(120)])
    search = FakeSearch([Place("Chicago, IL", 41.88, -87.63)])

    class Both:
        suggest = search.suggest
        truck_routes = routing.truck_routes

    monkeypatch.setattr(providers, "tomtom_client", Both)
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
    assert "Smoke trip passed" in report


def test_smoke_trip_needs_a_tomtom_key(settings):
    settings.TOMTOM_API_KEY = ""

    with pytest.raises(CommandError, match="TOMTOM_API_KEY"):
        call_command("smoke_trip", stdout=StringIO())


def test_smoke_trip_fails_when_the_plan_falls_short(live, monkeypatch):
    short = FakeRouting([long_route(0)])

    class Both:
        suggest = FakeSearch([Place("Chicago, IL", 41.88, -87.63)]).suggest
        truck_routes = short.truck_routes

    monkeypatch.setattr(providers, "tomtom_client", Both)

    with pytest.raises(CommandError, match="expected 3 routes, got 1"):
        call_command("smoke_trip", stdout=StringIO())


# ── Checks ──


def route(checkpoints=2, rest_stops=1):
    return {"checkpoints": [{}] * checkpoints, "rest_stops": [{}] * rest_stops}


def test_a_full_plan_has_no_problems():
    plan = {"routes": [route(), route(), route()], "recommendation": {"route_index": 1}}

    assert problems(plan) == []


def test_problems_name_what_is_missing():
    plan = {
        "routes": [route(checkpoints=1), route(rest_stops=0)],
        "recommendation": {"route_index": 5},
    }

    assert problems(plan) == [
        "expected 3 routes, got 2",
        "route 1 has fewer than 2 checkpoints",
        "route 2 has no rest stops",
        "recommendation points at no route",
    ]
