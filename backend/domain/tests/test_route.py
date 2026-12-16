import pytest

from domain.geo import LatLon
from domain.route import Anchor, build_route
from domain.schedule import ProfilePoint

# Three points along the equator, half a degree (about 34.5 mi) apart.
EQUATOR = [LatLon(0, 0), LatLon(0, 0.5), LatLon(0, 1)]


def test_points_between_anchors_split_distance_and_time_by_their_share_of_length():
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    assert [round(point.mile, 6) for point in route.points] == [0, 35, 70]
    assert [round(point.driving_s, 6) for point in route.points] == [0, 1800, 3600]
    assert route.distance_mi == pytest.approx(70)
    assert route.driving_s == 3600


def test_each_anchor_pins_its_point_so_speed_can_change_along_the_route():
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(1, 30, 1800), Anchor(2, 70, 2400)])

    assert [round(point.mile, 6) for point in route.points] == [0, 30, 70]
    assert [point.driving_s for point in route.points] == [0, 1800, 2400]


def test_a_missing_start_anchor_counts_as_zero_distance_and_time():
    route = build_route(EQUATOR, [Anchor(2, 70, 3600)])

    assert route.points[0].mile == 0
    assert route.points[0].driving_s == 0
    assert route.points[1].driving_s == pytest.approx(1800)


def test_anchors_that_repeat_a_point_or_go_backwards_are_ignored():
    route = build_route(
        EQUATOR,
        [
            Anchor(0, 0, 0),
            Anchor(1, 35, 1800),
            Anchor(1, 36, 1900),  # same point again: the first one wins
            Anchor(2, 70, 3600),
        ],
    )

    assert route.points[1].driving_s == 1800


def test_route_needs_an_anchor_at_its_last_point():
    with pytest.raises(ValueError, match="last point"):
        build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(1, 35, 1800)])


def test_route_needs_at_least_two_points():
    with pytest.raises(ValueError, match="two points"):
        build_route([LatLon(0, 0)], [Anchor(0, 0, 0)])


def test_repeated_points_at_leg_joins_are_kept_without_dividing_by_zero():
    points = [LatLon(0, 0), LatLon(0, 0.5), LatLon(0, 0.5), LatLon(0, 1)]

    route = build_route(points, [Anchor(0, 0, 0), Anchor(3, 70, 3600)])

    assert [round(point.mile, 6) for point in route.points] == [0, 35, 35, 70]


# ── Lookups ──


def test_at_mile_interpolates_position_and_driving_time():
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    point = route.at_mile(17.5)

    assert point.lat == pytest.approx(0)
    assert point.lon == pytest.approx(0.25)
    assert point.mile == 17.5
    assert point.driving_s == pytest.approx(900)


def test_at_mile_returns_the_ends_exactly():
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    assert route.at_mile(0) == route.points[0]
    assert route.at_mile(route.distance_mi) == route.points[-1]


@pytest.mark.parametrize("mile", [-0.1, 70.1])
def test_at_mile_rejects_miles_off_the_route(mile):
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    with pytest.raises(ValueError, match="outside"):
        route.at_mile(mile)


def test_profile_feeds_the_driving_schedule():
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    assert route.profile() == [ProfilePoint(point.driving_s, point.mile) for point in route.points]


def test_every_samples_each_interval_and_the_end_once():
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    assert [point.mile for point in route.every(25)] == [0, 25, 50, 70]
    assert [point.mile for point in route.every(35)] == [0, 35, 70]


@pytest.mark.parametrize("interval", [0, -1])
def test_every_needs_a_positive_interval(interval):
    route = build_route(EQUATOR, [Anchor(0, 0, 0), Anchor(2, 70, 3600)])

    with pytest.raises(ValueError, match="interval"):
        route.every(interval)
