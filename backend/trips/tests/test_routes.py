import pytest

from domain.alternatives import detour_waypoints
from providers.errors import NoRouteFound, ProviderError, ProviderRefused
from providers.tests.conftest import COLORADO_SPRINGS, DENVER
from trips.routes import DETOUR_SHARES, find_routes
from trips.tests.fakes import (
    DEPARTURE,
    DISTINCT,
    TOMTOM,
    VIA,
    FakeTomTom,
    detour,
)


def search(routing):
    return find_routes(routing, DENVER, COLORADO_SPRINGS, load_lb=42_000, departure=DEPARTURE)


def waypoints(route, round_index=0):
    return detour_waypoints(route, DETOUR_SHARES[round_index])


def test_three_distinct_routes_need_no_detours():
    routing = FakeTomTom(DISTINCT)

    result = search(routing)

    assert result.routes == tuple(DISTINCT)
    assert result.notices == ()
    assert routing.calls == [((DENVER, COLORADO_SPRINGS), 42_000, DEPARTURE, 2)]


def test_two_routes_get_a_third_through_a_detour_waypoint():
    first, second = waypoints(TOMTOM[0])
    routing = FakeTomTom([TOMTOM[0], TOMTOM[2]], dict([detour(first, [VIA]), detour(second, [])]))

    result = search(routing)

    assert result.routes == (TOMTOM[0], TOMTOM[2], VIA)
    assert result.notices == ()
    detour_calls = sorted(call for call in routing.calls if len(call[0]) == 3)
    assert detour_calls == sorted(
        [((DENVER, point, COLORADO_SPRINGS), 42_000, DEPARTURE, 0) for point in (first, second)]
    )


def test_one_route_gets_two_more_through_both_detour_waypoints():
    first, second = waypoints(TOMTOM[0])
    routing = FakeTomTom([TOMTOM[0]], dict([detour(first, [TOMTOM[2]]), detour(second, [VIA])]))

    result = search(routing)

    assert result.routes == (TOMTOM[0], TOMTOM[2], VIA)
    assert result.notices == ()


def test_near_duplicate_routes_from_tomtom_are_dropped_and_replaced():
    first, second = waypoints(TOMTOM[0])
    routing = FakeTomTom(TOMTOM, dict([detour(first, [VIA]), detour(second, [])]))

    result = search(routing)

    assert result.routes == (TOMTOM[0], TOMTOM[2], VIA)


def test_near_duplicate_detours_are_dropped_and_wider_detours_tried():
    first, second = waypoints(TOMTOM[0])
    third, fourth = waypoints(TOMTOM[0], round_index=1)
    routing = FakeTomTom(
        [TOMTOM[0]],
        dict(
            [
                detour(first, [TOMTOM[1]]),  # runs beside the first route
                detour(second, [TOMTOM[0]]),
                detour(third, [VIA]),
                detour(fourth, [TOMTOM[2]]),
            ]
        ),
    )

    result = search(routing)

    assert result.routes == (TOMTOM[0], VIA, TOMTOM[2])


def test_when_three_distinct_routes_cant_be_found_it_returns_what_exists_with_a_notice():
    routing = FakeTomTom([TOMTOM[0], TOMTOM[1]])

    result = search(routing)

    assert result.routes == (TOMTOM[0],)
    assert result.notices == ("Only 1 distinct truck route found between these places.",)
    assert len(routing.calls) == 1 + 2 * len(DETOUR_SHARES)


def test_notice_counts_two_routes_in_the_plural():
    result = search(FakeTomTom([TOMTOM[0], TOMTOM[2]]))

    assert result.notices == ("Only 2 distinct truck routes found between these places.",)


@pytest.mark.parametrize(
    "error", [NoRouteFound("none"), ProviderRefused("busy"), ProviderError("down")]
)
def test_failed_detours_are_skipped(error):
    first, second = waypoints(TOMTOM[0])
    routing = FakeTomTom(
        [TOMTOM[0], TOMTOM[2]], dict([detour(first, error), detour(second, [VIA])])
    )

    result = search(routing)

    assert result.routes == (TOMTOM[0], TOMTOM[2], VIA)


def test_failed_detours_say_more_routes_could_not_be_checked():
    first, second = waypoints(TOMTOM[0])
    third, fourth = waypoints(TOMTOM[0], round_index=1)
    refused = ProviderRefused("quota")
    routing = FakeTomTom(
        [TOMTOM[0]],
        dict(detour(point, refused) for point in (first, second, third, fourth)),
    )

    result = search(routing)

    assert result.routes == (TOMTOM[0],)
    assert result.notices == (
        "Only 1 distinct truck route found: TomTom couldn't route every alternative just now.",
    )


def test_failure_of_the_direct_request_propagates():
    with pytest.raises(NoRouteFound):
        search(FakeTomTom(NoRouteFound("none")))


def test_an_empty_answer_is_no_route():
    with pytest.raises(NoRouteFound):
        search(FakeTomTom([]))
