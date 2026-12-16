"""Great-circle geometry on a spherical Earth, in miles and compass degrees."""

import math
from collections.abc import Sequence
from typing import NamedTuple

EARTH_RADIUS_MI = 3958.7613  # mean radius
MILES_PER_DEGREE = EARTH_RADIUS_MI * math.pi / 180
METERS_PER_MILE = 1609.344


class LatLon(NamedTuple):
    """LatLon is a WGS84 position in decimal degrees."""

    lat: float
    lon: float


def distance_mi(a: LatLon, b: LatLon) -> float:
    """distance_mi is the haversine distance between two positions."""
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    half_dlat = (lat2 - lat1) / 2
    half_dlon = math.radians(b.lon - a.lon) / 2
    h = math.sin(half_dlat) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(half_dlon) ** 2
    return 2 * EARTH_RADIUS_MI * math.asin(math.sqrt(min(h, 1.0)))


def bearing_deg(a: LatLon, b: LatLon) -> float:
    """bearing_deg is the initial compass bearing from `a` to `b`, from 0 up to 360."""
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    dlon = math.radians(b.lon - a.lon)
    y = math.sin(dlon) * math.cos(lat2)
    x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
    return math.degrees(math.atan2(y, x)) % 360


def offset_point(start: LatLon, bearing: float, miles: float) -> LatLon:
    """offset_point is the position `miles` away from `start` along `bearing`."""
    lat1, lon1 = math.radians(start.lat), math.radians(start.lon)
    angle, theta = miles / EARTH_RADIUS_MI, math.radians(bearing)
    lat2 = math.asin(
        math.sin(lat1) * math.cos(angle) + math.cos(lat1) * math.sin(angle) * math.cos(theta)
    )
    lon2 = lon1 + math.atan2(
        math.sin(theta) * math.sin(angle) * math.cos(lat1),
        math.cos(angle) - math.sin(lat1) * math.sin(lat2),
    )
    return LatLon(math.degrees(lat2), (math.degrees(lon2) + 540) % 360 - 180)


def simplify(points: Sequence[LatLon], tolerance_mi: float) -> list[int]:
    """simplify returns the indexes Douglas–Peucker keeps: the line stays within tolerance.

    Distances are planar around the mean latitude, which is close enough over a few miles.
    """
    if len(points) < 3:
        return list(range(len(points)))
    scale = math.cos(math.radians(sum(point.lat for point in points) / len(points)))
    xy = [(point.lon * scale * MILES_PER_DEGREE, point.lat * MILES_PER_DEGREE) for point in points]

    keep = {0, len(points) - 1}
    spans = [(0, len(points) - 1)]
    while spans:
        first, last = spans.pop()
        if last - first < 2:
            continue
        distance, index = max(
            (_to_segment(xy[i], xy[first], xy[last]), i) for i in range(first + 1, last)
        )
        if distance > tolerance_mi:
            keep.add(index)
            spans += [(first, index), (index, last)]
    return sorted(keep)


def _to_segment(
    point: tuple[float, float], start: tuple[float, float], end: tuple[float, float]
) -> float:
    (px, py), (ax, ay), (bx, by) = point, start, end
    dx, dy = bx - ax, by - ay
    length_sq = dx * dx + dy * dy
    t = 0.0 if not length_sq else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)
