from itertools import pairwise

import pytest

from domain.alternatives import detour_waypoints, is_near_duplicate
from domain.geo import METERS_PER_MILE, LatLon, bearing_deg, distance_mi, offset_point
from domain.route import Anchor, build_route


def line(*coords):
    """line builds a route through `coords` driven at 60 mph."""
    miles = sum(distance_mi(a, b) for a, b in pairwise(coords))
    return build_route(list(coords), [Anchor(len(coords) - 1, miles * METERS_PER_MILE, miles * 60)])


NORTH = line(LatLon(40, -100), LatLon(41, -100), LatLon(42, -100))  # about 138 mi due north


# ── Detour waypoints ──


def test_detour_waypoints_sit_either_side_of_the_route_midpoint():
    east, west = detour_waypoints(NORTH, share=0.1)
    middle = NORTH.at_mile(NORTH.distance_mi / 2)
    straight = distance_mi(LatLon(40, -100), LatLon(42, -100))

    for waypoint in (east, west):
        assert distance_mi(LatLon(middle.lat, middle.lon), waypoint) == pytest.approx(
            0.1 * straight
        )
    assert bearing_deg(LatLon(middle.lat, middle.lon), east) == pytest.approx(90, abs=1)
    assert bearing_deg(LatLon(middle.lat, middle.lon), west) == pytest.approx(270, abs=1)


def test_detour_waypoints_scale_with_the_straight_line_not_the_road_length():
    winding = line(LatLon(40, -100), LatLon(41, -99), LatLon(42, -100))

    east, _ = detour_waypoints(winding, share=0.2)
    middle = winding.at_mile(winding.distance_mi / 2)

    straight = distance_mi(LatLon(40, -100), LatLon(42, -100))
    assert distance_mi(LatLon(middle.lat, middle.lon), east) == pytest.approx(0.2 * straight)


# ── Near-duplicates ──


def test_a_route_is_a_near_duplicate_of_itself():
    assert is_near_duplicate(NORTH, NORTH)


def test_a_route_a_few_hundred_yards_away_is_a_near_duplicate():
    beside = line(*(offset_point(point, 90, 0.2) for point in (LatLon(40, -100), LatLon(42, -100))))

    assert is_near_duplicate(NORTH, beside)


def test_a_parallel_route_miles_away_is_not_a_near_duplicate():
    parallel = line(*(offset_point(point, 90, 8) for point in (LatLon(40, -100), LatLon(42, -100))))

    assert not is_near_duplicate(NORTH, parallel)


def test_a_route_with_a_short_detour_is_a_near_duplicate():
    start, end = LatLon(40, -100), LatLon(42, -100)
    # Leaves the line for about 5 of 138 mi.
    detour = line(start, LatLon(41.48, -100), LatLon(41.5, -99.95), LatLon(41.52, -100), end)

    assert is_near_duplicate(NORTH, detour)
    assert is_near_duplicate(detour, NORTH)


def test_a_route_sharing_only_half_its_length_is_not_a_near_duplicate():
    start, end = LatLon(40, -100), LatLon(42, -100)
    split = line(start, LatLon(41, -100), LatLon(41.5, -99.5), end)

    assert not is_near_duplicate(NORTH, split)


def test_a_route_covering_another_plus_a_long_extra_stretch_is_not_a_near_duplicate():
    half = line(LatLon(40, -100), LatLon(41, -100))

    assert not is_near_duplicate(half, NORTH)
    assert not is_near_duplicate(NORTH, half)
