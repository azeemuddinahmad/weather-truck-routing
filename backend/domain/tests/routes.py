"""Straight test routes driven at a steady speed."""

from itertools import pairwise

from domain.geo import LatLon, distance_mi, offset_point
from domain.route import Anchor, build_route
from domain.schedule import HOUR

START = LatLon(40, -100)


def line(*coords, mph=60):
    """line is a route through `coords` at a steady `mph`."""
    miles = sum(distance_mi(a, b) for a, b in pairwise(coords))
    return build_route(list(coords), [Anchor(len(coords) - 1, miles, miles / mph * HOUR)])


def east(miles, mph=60, start=START):
    """east is a straight route due east of `start`, pinned to exactly `miles` long."""
    end = offset_point(start, 90, miles)
    return build_route([start, end], [Anchor(1, miles, miles / mph * HOUR)])
