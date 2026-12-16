import math
from collections import defaultdict
from itertools import combinations, pairwise

import pytest

from domain.corridor import (
    BUFFER_SPACINGS,
    MAX_POINTS,
    MIN_SPACING_MI,
    ROUTE_SPACINGS,
    corridor_grid,
)
from domain.geo import LatLon, distance_mi, offset_point
from domain.tests.routes import east, line

# About 1,100 mi across 10° of latitude, where a lattice in degrees would stretch east–west.
DIAGONAL = line(LatLon(35, -106), LatLon(45, -90))

DENVER, CHICAGO = LatLon(39.74, -104.99), LatLon(41.88, -87.63)


def via(north_mi):
    """via is a Denver → Chicago route bowing `north_mi` north (negative: south) at its middle."""
    return line(DENVER, offset_point(LatLon(40.8, -96.3), 0, north_mi), CHICAGO)


# Three routes 150 mi apart at their middles: at the starting spacing they'd need ~300 points.
SPREAD = [via(0), via(150), via(-150)]


def rows(grid):
    by_lat = defaultdict(list)
    for point in grid.points:
        by_lat[point.lat].append(point)
    return [sorted(by_lat[lat], key=lambda point: point.lon) for lat in sorted(by_lat)]


def nearest_mi(position, candidates):
    return min(distance_mi(position, candidate) for candidate in candidates)


# ── Spacing ──


@pytest.mark.parametrize(("miles", "spacing"), [(1000, 20), (2000, 40)])
def test_spacing_scales_with_trip_length(miles, spacing):
    assert corridor_grid([east(miles)]).spacing_mi == pytest.approx(spacing)


def test_spacing_follows_the_longest_route():
    assert corridor_grid([east(500), east(1000)]).spacing_mi == pytest.approx(1000 / ROUTE_SPACINGS)


def test_short_trips_use_the_minimum_spacing():
    assert corridor_grid([east(60)]).spacing_mi == MIN_SPACING_MI


# ── Even spacing ──


def test_rows_are_one_spacing_apart_in_miles():
    grid = corridor_grid([DIAGONAL])

    for south, north in pairwise(rows(grid)):
        gap = distance_mi(LatLon(south[0].lat, 0), LatLon(north[0].lat, 0))
        assert gap == pytest.approx(grid.spacing_mi, rel=1e-6)


def test_points_along_each_row_are_one_spacing_apart_in_miles_at_every_latitude():
    grid = corridor_grid([DIAGONAL])

    lattice = rows(grid)
    assert lattice[-1][0].lat - lattice[0][0].lat > 9
    for row in lattice:
        for left, right in pairwise(row):
            assert distance_mi(left, right) == pytest.approx(grid.spacing_mi, rel=1e-3)


def test_no_two_points_are_closer_than_the_spacing():
    grid = corridor_grid(SPREAD)

    assert len(set(grid.points)) == len(grid.points)
    for a, b in combinations(grid.points, 2):
        assert distance_mi(a, b) >= grid.spacing_mi * 0.999


# ── Coverage ──


def test_every_mile_of_every_route_has_a_point_within_half_a_lattice_diagonal():
    grid = corridor_grid(SPREAD)

    reach = grid.spacing_mi / math.sqrt(2) * 1.01
    for route in SPREAD:
        for sample in route.every(2):
            assert nearest_mi(sample.latlon, grid.points) <= reach


def test_every_point_lies_within_the_buffer_of_some_route():
    grid = corridor_grid(SPREAD)

    samples = [sample.latlon for route in SPREAD for sample in route.every(1)]
    buffer = grid.spacing_mi * BUFFER_SPACINGS
    for point in grid.points:
        assert nearest_mi(point, samples) <= buffer + 0.5


def test_overlapping_routes_share_their_points():
    route = east(800)

    assert corridor_grid([route, route]) == corridor_grid([route])


def test_a_corridor_needs_a_route():
    with pytest.raises(ValueError, match="at least one route"):
        corridor_grid([])


# ── Cap ──


def test_a_single_long_route_stays_within_the_cap_at_its_starting_spacing():
    grid = corridor_grid([east(3000)])

    assert grid.spacing_mi == pytest.approx(3000 / ROUTE_SPACINGS)
    assert len(grid.points) <= MAX_POINTS


def test_diverging_routes_widen_the_spacing_to_stay_within_the_cap():
    grid = corridor_grid(SPREAD)

    longest = max(route.distance_mi for route in SPREAD)
    assert grid.spacing_mi > longest / ROUTE_SPACINGS
    assert len(grid.points) <= MAX_POINTS
    # Widened in small steps, so the grid ends near the cap rather than far below it.
    assert len(grid.points) >= MAX_POINTS * 0.8
