"""A route's polyline with cumulative miles and driving time at every point."""

import math
from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import accumulate, pairwise

from domain.geo import LatLon, distance_mi
from domain.schedule import ProfilePoint


@dataclass(frozen=True, slots=True)
class Anchor:
    """Anchor pins a polyline point's distance and driving time, e.g. from an instruction."""

    index: int  # into the polyline
    mile: float  # from the route's start
    seconds: float  # driving time from the route's start


@dataclass(frozen=True, slots=True)
class RoutePoint:
    """RoutePoint is a position along a route with its mile marker and driving time."""

    lat: float
    lon: float
    mile: float
    driving_s: float

    @property
    def latlon(self) -> LatLon:
        """latlon is the point's position."""
        return LatLon(self.lat, self.lon)


# Keeps float noise in a route's length from adding a sample a hair from the last interval.
_SAME_MILE = 1e-6


@dataclass(frozen=True, slots=True)
class Route:
    """Route is a drivable polyline; miles and driving time never decrease along it."""

    points: tuple[RoutePoint, ...]

    @property
    def distance_mi(self) -> float:
        """distance_mi is the route's length."""
        return self.points[-1].mile

    @property
    def driving_s(self) -> float:
        """driving_s is the driving time from start to end, without rests."""
        return self.points[-1].driving_s

    def at_mile(self, mile: float) -> RoutePoint:
        """at_mile interpolates the position and driving time at a mile marker."""
        if not 0 <= mile <= self.distance_mi:
            raise ValueError(f"mile {mile} is outside 0 to {self.distance_mi}")
        i = bisect_left(self.points, mile, key=lambda point: point.mile)
        after = self.points[i]
        if i == 0 or after.mile == mile:
            return after
        before = self.points[i - 1]
        share = (mile - before.mile) / (after.mile - before.mile)
        return RoutePoint(
            lat=before.lat + (after.lat - before.lat) * share,
            lon=before.lon + (after.lon - before.lon) * share,
            mile=mile,
            driving_s=before.driving_s + (after.driving_s - before.driving_s) * share,
        )

    def every(self, interval_mi: float) -> list[RoutePoint]:
        """every samples the route every `interval_mi` from the start, plus the end once."""
        if interval_mi <= 0:
            raise ValueError(f"interval {interval_mi} must be positive")
        count = math.ceil((self.distance_mi - _SAME_MILE) / interval_mi)
        miles = [i * interval_mi for i in range(count)] + [self.distance_mi]
        return [self.at_mile(mile) for mile in miles]

    def profile(self) -> list[ProfilePoint]:
        """profile is the route as the driving schedule reads it."""
        return [ProfilePoint(point.driving_s, point.mile) for point in self.points]


def build_route(coords: Sequence[LatLon], anchors: Sequence[Anchor]) -> Route:
    """build_route spreads distance and time between anchors by each stretch's share of length.

    The last point needs an anchor; a missing first anchor counts as zero.
    """
    if len(coords) < 2:
        raise ValueError("a route needs at least two points")
    pinned = _monotonic([Anchor(0, 0, 0), *sorted(anchors, key=lambda anchor: anchor.index)])
    if pinned[-1].index != len(coords) - 1:
        raise ValueError("a route needs an anchor at its last point")

    lengths = list(accumulate((distance_mi(a, b) for a, b in pairwise(coords)), initial=0.0))
    points = [_point(coords[0], pinned[0], pinned[0], 0, lengths)]
    for start, end in pairwise(pinned):
        points.extend(
            _point(coords[i], start, end, i, lengths) for i in range(start.index + 1, end.index + 1)
        )
    return Route(tuple(points))


def _monotonic(anchors: Sequence[Anchor]) -> list[Anchor]:
    kept = [anchors[0]]
    for anchor in anchors[1:]:
        last = kept[-1]
        if (
            anchor.index > last.index
            and anchor.mile >= last.mile
            and anchor.seconds >= last.seconds
        ):
            kept.append(anchor)
    return kept


def _point(
    coord: LatLon, start: Anchor, end: Anchor, i: int, lengths: Sequence[float]
) -> RoutePoint:
    span = lengths[end.index] - lengths[start.index]
    share = (lengths[i] - lengths[start.index]) / span if span else 1.0
    return RoutePoint(
        lat=coord.lat,
        lon=coord.lon,
        mile=start.mile + (end.mile - start.mile) * share,
        driving_s=start.seconds + (end.seconds - start.seconds) * share,
    )
