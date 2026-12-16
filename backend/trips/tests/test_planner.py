from datetime import timedelta

import pytest

from domain.corridor import corridor_grid
from domain.risk import RiskLevel
from domain.schedule import RestKind
from domain.tests.routes import east
from providers.open_meteo import Reading
from providers.tests.conftest import COLORADO_SPRINGS, DENVER
from trips.planner import TripRequest, plan_trip
from trips.tests.fakes import (
    DEPARTURE,
    DISTINCT,
    TOMTOM,
    FakeTomTom,
    FakeWeather,
    calm,
)


def request(load_lb=42_000, interval_mi=10):
    return TripRequest(DENVER, COLORADO_SPRINGS, DEPARTURE, load_lb, interval_mi)


def windy(mph):
    return lambda _point, _eta: Reading(wind_mph=mph, gust_mph=mph + 10, rain_in_hr=0, snow_in_hr=0)


def test_every_route_gets_checkpoints_at_the_interval_with_etas():
    plan = plan_trip(request(interval_mi=10), FakeTomTom(DISTINCT), FakeWeather(calm))

    assert [planned.route for planned in plan.routes] == DISTINCT
    for planned in plan.routes:
        miles = [checkpoint.checkpoint.mile for checkpoint in planned.checkpoints]
        assert miles[:3] == [0, 10, 20]
        assert miles[-1] == pytest.approx(planned.route.distance_mi)
        assert planned.checkpoints[0].checkpoint.eta == DEPARTURE
        assert planned.checkpoints[-1].checkpoint.eta == planned.schedule.arrival


def test_one_weather_lookup_covers_every_checkpoint_of_every_route():
    weather = FakeWeather(calm)

    plan = plan_trip(request(), FakeTomTom(DISTINCT), weather)

    asked = weather.calls[0]
    assert len(weather.calls) == 1
    assert len(asked) == sum(len(planned.checkpoints) for planned in plan.routes)
    first = plan.routes[0].checkpoints[1].checkpoint
    assert asked[1] == (first.latlon, first.eta)


def test_checkpoints_are_classified_with_the_load():
    heavy = plan_trip(request(load_lb=42_000), FakeTomTom(DISTINCT), FakeWeather(windy(38)))
    light = plan_trip(request(load_lb=30_000), FakeTomTom(DISTINCT), FakeWeather(windy(38)))

    heavy_risk = heavy.routes[0].checkpoints[0].risk
    assert heavy_risk.level == RiskLevel.SEVERE
    assert heavy_risk.reason == "Wind 38 mph + 42,000 lb → Severe"
    assert light.routes[0].checkpoints[0].risk.level == RiskLevel.HIGH
    assert heavy.routes[0].checkpoints[0].reading.gust_mph == 48


def test_missing_weather_is_unknown_and_its_notices_are_kept():
    weather = FakeWeather(lambda _point, _eta: None, notices=["The weather service is down."])

    plan = plan_trip(request(), FakeTomTom(DISTINCT), weather)

    assert {c.risk.level for planned in plan.routes for c in planned.checkpoints} == {
        RiskLevel.UNKNOWN
    }
    assert plan.notices == ("The weather service is down.",)
    assert plan.ranking.incomplete_weather


def test_route_search_notices_come_before_weather_notices():
    weather = FakeWeather(calm, notices=["weather notice"])

    plan = plan_trip(request(), FakeTomTom([TOMTOM[0]]), weather)

    assert plan.notices == (
        "Only 1 distinct truck route found between these places.",
        "weather notice",
    )


def test_segments_and_score_come_from_the_checkpoints_and_schedule():
    plan = plan_trip(request(), FakeTomTom(DISTINCT), FakeWeather(windy(30)))

    planned = plan.routes[0]
    assert planned.segments[0].start_mile == 0
    assert planned.segments[-1].end_mile == pytest.approx(planned.route.distance_mi)
    assert planned.score.miles_by_level[RiskLevel.MODERATE] == pytest.approx(
        planned.route.distance_mi
    )
    assert planned.score.trip_s == planned.schedule.trip_s


def test_the_recommendation_avoids_the_windy_route():
    # Wind is high only east of -104.7, which only the waypoint route crosses.
    def east_is_windy(point, eta):
        return windy(40)(point, eta) if point.lon > -104.7 else calm(point, eta)

    plan = plan_trip(request(load_lb=0), FakeTomTom(DISTINCT), FakeWeather(east_is_windy))

    assert plan.ranking.order[-1] == 2
    assert plan.ranking.recommended == 0
    assert plan.ranking.reason.startswith("Shortest total trip time")


def test_the_corridor_grid_spans_every_route():
    plan = plan_trip(request(), FakeTomTom(DISTINCT), FakeWeather(calm))

    assert plan.corridor_grid == corridor_grid(DISTINCT)


def test_rest_stops_are_placed_on_the_route():
    long_route = east(600)  # 10 h of driving: one break after 8 h

    plan = plan_trip(request(interval_mi=50), FakeTomTom([long_route]), FakeWeather(calm))

    (rest,) = plan.routes[0].rest_stops
    assert rest.stop.kind == RestKind.BREAK
    assert rest.stop.start == DEPARTURE + timedelta(hours=8)
    expected = long_route.at_mile(rest.stop.mile)
    assert (rest.lat, rest.lon) == (expected.lat, expected.lon)
