"""Extra route candidates: detour waypoints beside a route, and a test for near-duplicate routes."""

import math

from domain.geo import LatLon, bearing_deg, distance_mi, offset_point
from domain.route import Route

SAMPLE_MI = 0.5
# About a mile; with its neighbours a cell catches roads within 1–2 mi, which share their weather.
CELL_DEG = 0.015
NEAR_DUPLICATE_SHARE = 0.9


def detour_waypoints(route: Route, share: float) -> tuple[LatLon, LatLon]:
    """detour_waypoints offsets the route's midpoint to each side by `share` of the trip's span.

    The offset runs at right angles to the straight line from start to end.
    """
    start, end = route.points[0].latlon, route.points[-1].latlon
    middle = route.at_mile(route.distance_mi / 2).latlon
    heading = bearing_deg(start, end)
    miles = share * distance_mi(start, end)
    return offset_point(middle, heading + 90, miles), offset_point(middle, heading - 90, miles)


def is_near_duplicate(a: Route, b: Route) -> bool:
    """is_near_duplicate is true when each route runs within about a mile of the other for 90%."""
    return min(_share_near(a, b), _share_near(b, a)) >= NEAR_DUPLICATE_SHARE


def _share_near(route: Route, other: Route) -> float:
    cells = {_cell(point.latlon) for point in other.every(SAMPLE_MI)}
    samples = [_cell(point.latlon) for point in route.every(SAMPLE_MI)]
    near = sum(
        any((lat + dlat, lon + dlon) in cells for dlat in (-1, 0, 1) for dlon in (-1, 0, 1))
        for lat, lon in samples
    )
    return near / len(samples)


def _cell(point: LatLon) -> tuple[int, int]:
    return math.floor(point.lat / CELL_DEG), math.floor(point.lon / CELL_DEG)
