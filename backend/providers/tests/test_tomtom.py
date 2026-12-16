from datetime import UTC, datetime, timedelta

import httpx
import pytest

from domain.geo import METERS_PER_MILE, LatLon
from providers.errors import NoRouteFound, ProviderError, ProviderRefused
from providers.tests.conftest import COLORADO_SPRINGS, DENVER, load_fixture
from providers.tomtom import Place, TomTomClient, parse_places, parse_routes

KEY = "test-key-123"
ROUTES = load_fixture("tomtom_routes_denver_colorado_springs.json")
VIA = load_fixture("tomtom_route_via_waypoint.json")


def future(hours=2):
    return datetime.now(UTC).replace(microsecond=0) + timedelta(hours=hours)


# ── Suggestions ──


def test_parse_places_reads_label_and_position():
    places = parse_places(load_fixture("tomtom_search_chicag.json"))

    assert len(places) == 5
    assert places[0] == Place("Chicago, IL", 41.883229, -87.632398)
    assert places[1].label == "Chicago, ND"


def test_parse_places_skips_results_without_a_label_or_position():
    payload = {
        "results": [
            {"address": {"freeformAddress": "No position"}},
            {"position": {"lat": 1, "lon": 2}, "address": {}},
            {"position": {"lat": 1, "lon": 2}, "address": {"freeformAddress": "Kept"}},
        ]
    }

    assert parse_places(payload) == [Place("Kept", 1, 2)]


def test_suggest_runs_a_us_typeahead_search(recorder):
    recorder.reply(json_body=load_fixture("tomtom_search_chicag.json"))
    client = TomTomClient(KEY, recorder.client())

    places = client.suggest("Chicag")

    assert places[0].label == "Chicago, IL"
    request = recorder.requests[0]
    assert request.url.path == "/maps/orbis/places/search/Chicag.json"
    params = request.url.params
    assert params["typeahead"] == "true"
    assert params["countrySet"] == "US"
    assert params["apiVersion"] == "1"
    assert params["limit"] == "5"
    assert params["key"] == KEY


def test_suggest_encodes_slashes_and_spaces_in_the_query(recorder):
    recorder.reply(json_body={"results": []})

    TomTomClient(KEY, recorder.client()).suggest("A/B St")

    assert recorder.requests[0].url.raw_path.startswith(
        b"/maps/orbis/places/search/A%2FB%20St.json"
    )


# ── Truck routes ──


def test_parse_routes_reads_every_route_with_totals_from_the_summary():
    routes = parse_routes(ROUTES)

    assert len(routes) == 3
    for route, raw in zip(routes, ROUTES["routes"], strict=True):
        assert len(route.points) == sum(len(leg["points"]) for leg in raw["legs"])
        assert route.distance_mi == pytest.approx(
            raw["summary"]["lengthInMeters"] / METERS_PER_MILE
        )
        assert route.driving_s == raw["summary"]["travelTimeInSeconds"]


def test_parse_routes_pins_each_instruction_to_its_distance_and_travel_time():
    route = parse_routes(ROUTES)[0]

    for instruction in ROUTES["routes"][0]["guidance"]["instructions"]:
        point = route.points[instruction["pointIndex"]]
        assert point.mile == pytest.approx(instruction["routeOffsetInMeters"] / METERS_PER_MILE)
        assert point.driving_s == instruction["travelTimeInSeconds"]


def test_parse_routes_joins_the_legs_of_a_route_through_a_waypoint():
    route = parse_routes(VIA)[0]
    raw = VIA["routes"][0]
    waypoint = next(
        instruction
        for instruction in raw["guidance"]["instructions"]
        if instruction["instructionType"] == "LOCATION_WAYPOINT"
    )

    assert len(route.points) == sum(len(leg["points"]) for leg in raw["legs"])
    assert route.points[waypoint["pointIndex"]].driving_s == waypoint["travelTimeInSeconds"]
    assert route.driving_s == raw["summary"]["travelTimeInSeconds"]


def test_parse_routes_without_guidance_spreads_the_summary_over_the_polyline():
    raw = {
        "routes": [
            {
                "summary": {"lengthInMeters": 1000, "travelTimeInSeconds": 100},
                "legs": [
                    {
                        "points": [
                            {"latitude": 0, "longitude": 0},
                            {"latitude": 0, "longitude": 0.01},
                        ]
                    }
                ],
            }
        ]
    }

    route = parse_routes(raw)[0]

    assert route.driving_s == 100
    assert route.distance_mi == pytest.approx(1000 / METERS_PER_MILE)


def test_truck_routes_sends_the_load_and_asks_for_alternatives(recorder):
    recorder.reply(json_body=ROUTES)
    departure = future()

    routes = TomTomClient(KEY, recorder.client()).truck_routes(
        [DENVER, COLORADO_SPRINGS], load_lb=42_000, departure=departure, alternatives=2
    )

    assert len(routes) == 3
    request = recorder.requests[0]
    assert (
        request.url.path
        == "/routing/1/calculateRoute/39.739200,-104.990300:38.833900,-104.821400/json"
    )
    params = request.url.params
    assert params["travelMode"] == "truck"
    assert params["vehicleWeight"] == "34927"  # 42,000 lb load + 35,000 lb empty truck, in kg
    assert params["vehicleCommercial"] == "true"
    assert params["maxAlternatives"] == "2"
    assert params["instructionsType"] == "coded"
    assert params["routeRepresentation"] == "polyline"
    assert params["departAt"] == departure.isoformat()
    assert params["key"] == KEY


def test_an_empty_truck_is_still_routed_at_its_own_weight(recorder):
    recorder.reply(json_body=ROUTES)

    TomTomClient(KEY, recorder.client()).truck_routes(
        [DENVER, COLORADO_SPRINGS], load_lb=0, departure=future(), alternatives=2
    )

    assert recorder.requests[0].url.params["vehicleWeight"] == "15876"  # 35,000 lb


def test_truck_routes_routes_through_waypoints_in_order(recorder):
    recorder.reply(json_body=VIA)
    via = LatLon(39.28, -104.5)

    TomTomClient(KEY, recorder.client()).truck_routes(
        [DENVER, via, COLORADO_SPRINGS], load_lb=0, departure=future(), alternatives=0
    )

    request = recorder.requests[0]
    assert ":39.280000,-104.500000:" in request.url.path
    assert request.url.params["maxAlternatives"] == "0"


def test_truck_routes_departing_within_a_minute_asks_for_now(recorder):
    # A time a moment ahead could be past by the time TomTom reads it.
    recorder.reply(json_body=ROUTES)

    TomTomClient(KEY, recorder.client()).truck_routes(
        [DENVER, COLORADO_SPRINGS], load_lb=0, departure=future(hours=0.01), alternatives=2
    )

    assert recorder.requests[0].url.params["departAt"] == "now"


def test_truck_routes_departing_now_or_earlier_asks_for_now(recorder):
    recorder.reply(json_body=ROUTES)

    TomTomClient(KEY, recorder.client()).truck_routes(
        [DENVER, COLORADO_SPRINGS], load_lb=0, departure=future(hours=-0.1), alternatives=2
    )

    assert recorder.requests[0].url.params["departAt"] == "now"


# ── Errors ──


def route_with(recorder):
    return TomTomClient(KEY, recorder.client()).truck_routes(
        [DENVER, COLORADO_SPRINGS], load_lb=0, departure=future(), alternatives=2
    )


def test_no_route_found_is_its_own_error(recorder):
    recorder.reply(400, load_fixture("tomtom_no_route.json"))

    with pytest.raises(NoRouteFound):
        route_with(recorder)


def test_a_place_off_the_road_network_is_no_route(recorder):
    body = {"detailedError": {"code": "MAP_MATCHING_FAILURE", "message": "Origin not matched"}}
    recorder.reply(400, body)

    with pytest.raises(NoRouteFound):
        route_with(recorder)


def test_rate_limit_or_spent_quota_is_a_refusal(recorder):
    recorder.reply(429, {"detailedError": {"code": "TooManyRequests"}})

    with pytest.raises(ProviderRefused):
        route_with(recorder)


@pytest.mark.parametrize(
    "reply",
    [
        lambda recorder: recorder.reply(403, load_fixture("tomtom_forbidden.json")),
        lambda recorder: recorder.reply(400, {"detailedError": {"code": "BAD_INPUT"}}),
        lambda recorder: recorder.reply(503, {}),
        lambda recorder: recorder.reply(200, {"unexpected": True}),
        lambda recorder: recorder.fail(httpx.ReadTimeout("timed out")),
    ],
    ids=["forbidden", "bad-request", "unavailable", "malformed", "timeout"],
)
def test_other_failures_are_provider_errors_that_never_reveal_the_key(recorder, reply):
    reply(recorder)

    with pytest.raises(ProviderError) as raised:
        route_with(recorder)

    assert type(raised.value) is ProviderError
    assert KEY not in str(raised.value)


def test_suggest_failures_are_provider_errors(recorder):
    recorder.reply(429, {})

    with pytest.raises(ProviderRefused):
        TomTomClient(KEY, recorder.client()).suggest("Chi")
