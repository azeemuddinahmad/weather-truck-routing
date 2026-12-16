"""Corridor grid: evenly spaced points around a trip's routes, where the heatmap shows weather.

Even spacing keeps the heatmap's colour about risk, not density; columns don't line up across rows.
"""

import math
from collections.abc import Iterator, Sequence
from dataclasses import dataclass

from domain.geo import MILES_PER_DEGREE, LatLon, distance_mi
from domain.route import Route

MAX_POINTS = 150
# Below this the points outnumber the weather models' cells: more requests, no more detail.
MIN_SPACING_MI = 5.0
ROUTE_SPACINGS = 50  # the longest route spans this many spacings, unless the cap widens them
# One spacing each side keeps 2–3 points across the corridor and every route mile near a point.
BUFFER_SPACINGS = 1.0
WIDEN = 1.1  # least spacing growth per step while the grid is over the cap
SAMPLES_PER_SPACING = 4  # route samples per spacing, so the buffer follows the route closely
_REACH = math.ceil(BUFFER_SPACINGS) + 1  # rows or columns to search, one more for rounding

type _Node = tuple[int, int]  # lattice row north of the equator, column east of Greenwich


@dataclass(frozen=True, slots=True)
class CorridorGrid:
    """CorridorGrid is points `spacing_mi` apart, ordered south to north, then west to east."""

    spacing_mi: float
    points: tuple[LatLon, ...]


def corridor_grid(routes: Sequence[Route]) -> CorridorGrid:
    """corridor_grid lays an even lattice over the buffer around every route, within MAX_POINTS.

    The spacing starts at the longest route's length over ROUTE_SPACINGS and widens to fit the cap.
    """
    if not routes:
        raise ValueError("a corridor needs at least one route")
    spacing = max(MIN_SPACING_MI, max(route.distance_mi for route in routes) / ROUTE_SPACINGS)
    while len(nodes := _nodes(routes, spacing)) > MAX_POINTS:
        # The count falls about as 1/spacing, so one jump lands near the cap.
        spacing *= max(WIDEN, len(nodes) / MAX_POINTS)
    return CorridorGrid(spacing, tuple(_position(node, spacing) for node in sorted(nodes)))


def _nodes(routes: Sequence[Route], spacing: float) -> set[_Node]:
    step = spacing / SAMPLES_PER_SPACING
    return {
        node
        for route in routes
        for sample in route.every(step)
        for node in _near(sample.latlon, spacing)
    }


def _near(center: LatLon, spacing: float) -> Iterator[_Node]:
    row = round(center.lat * MILES_PER_DEGREE / spacing)
    for i in range(row - _REACH, row + _REACH + 1):
        column = round(center.lon / _column_deg(i, spacing))
        for j in range(column - _REACH, column + _REACH + 1):
            if distance_mi(center, _position((i, j), spacing)) <= spacing * BUFFER_SPACINGS:
                yield i, j


def _position(node: _Node, spacing: float) -> LatLon:
    row, column = node
    return LatLon(_row_lat(row, spacing), column * _column_deg(row, spacing))


def _row_lat(row: int, spacing: float) -> float:
    return row * spacing / MILES_PER_DEGREE


def _column_deg(row: int, spacing: float) -> float:
    # Each row's longitude step shrinks with the parallel, so columns stay `spacing` miles apart.
    return spacing / (MILES_PER_DEGREE * math.cos(math.radians(_row_lat(row, spacing))))
