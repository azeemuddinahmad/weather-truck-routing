import logging
from datetime import UTC, datetime, timedelta

import pytest

from api import providers
from domain.corridor import MAX_POINTS, corridor_grid
from providers.errors import NoRouteFound, ProviderError, ProviderRefused
from providers.open_meteo import Reading
from providers.tests.conftest import COLORADO_SPRINGS, DENVER
from trips.tests.fakes import DISTINCT, TOMTOM, FakeTomTom, FakeWeather


def departure(hours=2):
    return (datetime.now(UTC) + timedelta(hours=hours)).replace(microsecond=0)


def trip(**changes):
    body = {
        "origin": {"lat": DENVER.lat, "lon": DENVER.lon, "label": "Denver, CO"},
        "destination": {"lat": COLORADO_SPRINGS.lat, "lon": COLORADO_SPRINGS.lon},
        "departure": departure().isoformat(),
        "load_lb": 42_000,
        "interval_mi": 25,
    }
    return body | changes


def plan(client, body):
    return client.post("/api/trips/plan", body, content_type="application/json")


# ── Plans ──


def test_plan_returns_three_routes_with_a_recommendation(client, routing, weather):
    response = plan(client, trip())

    assert response.status_code == 200
    body = response.json()
    assert len(body["routes"]) == 3
    assert body["recommendation"] == {
        "route_index": 0,
        "order": [0, 1, 2],
        "reason": "Shortest total trip time: 1 h 11 min vs 1 h 42 min",
        "incomplete_weather": False,
    }
    assert body["notices"] == []
    assert body["request"]["origin"] == {
        "lat": DENVER.lat,
        "lon": DENVER.lon,
        "label": "Denver, CO",
    }
    assert body["request"]["destination"]["label"] == ""
    assert body["request"]["load_lb"] == 42_000
    assert body["request"]["interval_mi"] == 25


def test_plan_routes_carry_geometry_totals_and_times(client, routing, weather):
    sent = departure()

    route = plan(client, trip(departure=sent.isoformat())).json()["routes"][0]

    assert route["index"] == 0
    assert route["distance_mi"] == round(TOMTOM[0].distance_mi, 2)
    assert route["driving_s"] == TOMTOM[0].driving_s
    assert route["trip_s"] == TOMTOM[0].driving_s
    assert route["departure"] == sent.isoformat().replace("+00:00", "Z")
    assert route["arrival"] == (sent + timedelta(seconds=TOMTOM[0].driving_s)).isoformat().replace(
        "+00:00", "Z"
    )
    first, last = TOMTOM[0].points[0], TOMTOM[0].points[-1]
    assert route["geometry"][0] == [round(first.lon, 5), round(first.lat, 5)]
    assert route["geometry"][-1] == [round(last.lon, 5), round(last.lat, 5)]
    # Simplified for the map: within about 30 m of the full polyline, with far fewer points.
    assert len(route["geometry"]) < len(TOMTOM[0].points) / 5
    assert route["rest_stops"] == []


def test_plan_checkpoints_carry_eta_weather_level_and_reason(client, routing, monkeypatch):
    windy = FakeWeather(lambda _p, _e: Reading(38, 50, 0.02, 0))
    monkeypatch.setattr(providers, "weather_client", lambda: windy)

    checkpoints = plan(client, trip()).json()["routes"][0]["checkpoints"]

    assert [checkpoint["mile"] for checkpoint in checkpoints] == [0, 25, 50, 70.76]
    first = checkpoints[0]
    assert first["eta"].endswith("Z")
    assert first["weather"] == {"wind_mph": 38, "gust_mph": 50, "rain_in_hr": 0.02, "snow_in_hr": 0}
    assert first["level"] == "severe"
    assert first["reason"] == "Wind 38 mph + 42,000 lb → Severe"
    assert first["load_rule_applied"] is True


def test_plan_routes_carry_segments_and_score(client, routing, weather):
    route = plan(client, trip()).json()["routes"][0]

    assert route["segments"][0] == {"start_mile": 0, "end_mile": 25, "level": "low"}
    assert route["score"] == {
        "miles_by_level": {
            "low": 70.76,
            "moderate": 0,
            "high": 0,
            "severe": 0,
            "no_travel": 0,
        },
        "unknown_miles": 0,
        "average_risk": 0,
    }


def test_plan_carries_the_corridor_grid_as_lon_lat_pairs(client, routing, weather):
    expected = corridor_grid(DISTINCT)

    grid = plan(client, trip()).json()["corridor_grid"]

    assert grid["spacing_mi"] == round(expected.spacing_mi, 2)
    assert grid["points"] == [
        [round(point.lon, 4), round(point.lat, 4)] for point in expected.points
    ]
    assert 0 < len(grid["points"]) <= MAX_POINTS
    for lon, lat in grid["points"]:
        assert -106 < lon < -103 and 38 < lat < 41  # around Denver and Colorado Springs


def test_unknown_weather_is_null_with_notices(client, routing, monkeypatch):
    down = FakeWeather(lambda _p, _e: None, notices=["The weather service is unavailable."])
    monkeypatch.setattr(providers, "weather_client", lambda: down)

    body = plan(client, trip()).json()

    checkpoint = body["routes"][0]["checkpoints"][0]
    assert checkpoint["weather"] is None
    assert checkpoint["level"] == "unknown"
    assert body["routes"][0]["score"]["average_risk"] is None
    assert body["notices"] == ["The weather service is unavailable."]
    assert body["recommendation"]["incomplete_weather"] is True


def test_plan_sends_the_request_to_the_router(client, routing, weather):
    sent = departure()

    plan(client, trip(departure=sent.isoformat(), load_lb=30_000.5))

    stops, load_lb, departed, alternatives = routing.calls[0]
    assert stops == (DENVER, COLORADO_SPRINGS)
    assert load_lb == 30_000.5
    assert departed == sent
    assert alternatives == 2


def test_plan_with_fewer_routes_says_so(client, monkeypatch, weather):
    monkeypatch.setattr(providers, "tomtom_client", lambda: FakeTomTom([TOMTOM[0]]))

    body = plan(client, trip()).json()

    assert len(body["routes"]) == 1
    assert body["notices"] == ["Only 1 distinct truck route found between these places."]
    assert body["recommendation"]["reason"] == "Only one route found"


# ── Validation ──


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"origin": None}, "origin"),
        ({"origin": {"lat": 91, "lon": 0}}, "origin"),
        ({"destination": {"lat": 0, "lon": -181}}, "destination"),
        ({"destination": {"lat": 40}}, "destination"),
        ({"departure": "tomorrow"}, "departure"),
        ({"departure": departure(hours=-1).isoformat()}, "departure"),
        ({"departure": departure(hours=7 * 24 + 1).isoformat()}, "departure"),
        ({"load_lb": -1}, "load_lb"),
        ({"load_lb": 45_001}, "load_lb"),
        ({"load_lb": "heavy"}, "load_lb"),
        ({"interval_mi": 30}, "interval_mi"),
        ({"interval_mi": None}, "interval_mi"),
    ],
)
def test_invalid_requests_are_rejected_naming_the_field(client, routing, weather, changes, field):
    response = plan(client, trip(**changes))

    assert response.status_code == 400
    assert field in response.json()
    assert routing.calls == []


@pytest.mark.parametrize("field", ["origin", "destination", "departure", "load_lb", "interval_mi"])
def test_every_field_is_required(client, routing, weather, field):
    body = trip()
    del body[field]

    assert plan(client, body).status_code == 400


def test_the_heaviest_load_keeps_the_truck_within_80_000_lb(client, routing, weather):
    response = plan(client, trip(load_lb=45_000))

    assert response.status_code == 200
    assert routing.calls[0][1] == 45_000


def test_risk_uses_the_load_alone_not_the_truck_weight(client, routing, monkeypatch):
    # 47 mph over a 30,000 lb load is Severe; the 65,000 lb gross would make it No Travel.
    gusty = FakeWeather(lambda _p, _e: Reading(47, 60, 0, 0))
    monkeypatch.setattr(providers, "weather_client", lambda: gusty)

    body = plan(client, trip(load_lb=30_000)).json()

    checkpoint = body["routes"][0]["checkpoints"][0]
    assert checkpoint["level"] == "severe"
    assert checkpoint["reason"] == "Wind 47 mph → Severe"
    assert routing.calls[0][1] == 30_000


def test_departure_a_few_minutes_ago_counts_as_now(client, routing, weather):
    response = plan(client, trip(departure=departure(hours=-0.1).isoformat()))

    assert response.status_code == 200


def test_origin_and_destination_must_differ(client, routing, weather):
    response = plan(client, trip(destination={"lat": DENVER.lat, "lon": DENVER.lon}))

    assert response.status_code == 400
    assert "destination" in response.json()


def test_malformed_json_is_rejected(client):
    response = client.post("/api/trips/plan", "{", content_type="application/json")

    assert response.status_code == 400


# ── Provider trouble ──


@pytest.mark.parametrize(
    ("error", "status", "level"),
    [
        (NoRouteFound("none"), 422, logging.WARNING),
        (ProviderRefused("busy"), 503, logging.WARNING),
        (ProviderError("down"), 502, logging.ERROR),
    ],
)
def test_routing_trouble_is_reported_and_logged(
    client, monkeypatch, weather, api_log, error, status, level
):
    monkeypatch.setattr(providers, "tomtom_client", lambda: FakeTomTom(error))

    response = plan(client, trip())

    assert response.status_code == status
    assert "error" in response.json()
    assert api_log() == [("api.views", level, f"{type(error).__name__}: {error}")]


def test_plan_without_a_tomtom_key_is_unavailable(client, settings, weather, api_log):
    settings.TOMTOM_API_KEY = ""

    assert plan(client, trip()).status_code == 503
    assert api_log() == [("api.views", logging.ERROR, "NotConfigured: TOMTOM_API_KEY is not set")]


def test_plan_rejects_get(client):
    assert client.get("/api/trips/plan").status_code == 405
