"""Extra route candidates: detour waypoints beside a route, and a test for near-duplicate routes."""

import math

from domain.geo import LatLon, bearing_deg, distance_mi, offset_point
from domain.route import Route, RoutePoint

SAMPLE_MI = 0.5
# About a mile; with its neighbours a cell catches roads within 1–2 mi, which share their weather.
CELL_DEG = 0.015
NEAR_DUPLICATE_SHARE = 0.9


def detour_waypoints(route: Route, share: float) -> tuple[LatLon, LatLon]:
    """detour_waypoints offsets the route's midpoint to each side by `share` of the trip's span.

    The offset runs at right angles to the straight line from start to end.
    """
    start, end = _latlon(route.points[0]), _latlon(route.points[-1])
    middle = _latlon(route.at_mile(route.distance_mi / 2))
    heading = bearing_deg(start, end)
    miles = share * distance_mi(start, end)
    return offset_point(middle, heading + 90, miles), offset_point(middle, heading - 90, miles)


def is_near_duplicate(a: Route, b: Route) -> bool:
    """is_near_duplicate is true when each route runs within about a mile of the other for 90%."""
    return min(_share_near(a, b), _share_near(b, a)) >= NEAR_DUPLICATE_SHARE


def _share_near(route: Route, other: Route) -> float:
    cells = {_cell(point) for point in _samples(other)}
    samples = [_cell(point) for point in _samples(route)]
    near = sum(
        any((lat + dlat, lon + dlon) in cells for dlat in (-1, 0, 1) for dlon in (-1, 0, 1))
        for lat, lon in samples
    )
    return near / len(samples)


def _samples(route: Route) -> list[LatLon]:
    count = math.floor(route.distance_mi / SAMPLE_MI)
    miles = [i * SAMPLE_MI for i in range(count + 1)] + [route.distance_mi]
    return [_latlon(route.at_mile(mile)) for mile in miles]


def _cell(point: LatLon) -> tuple[int, int]:
    return math.floor(point.lat / CELL_DEG), math.floor(point.lon / CELL_DEG)


def _latlon(point: RoutePoint) -> LatLon:
    return LatLon(point.lat, point.lon)
