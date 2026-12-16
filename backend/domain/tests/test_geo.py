import pytest

from domain.geo import LatLon, bearing_deg, distance_mi, offset_point, simplify

MILES_PER_DEGREE_LAT = 69.093  # on the mean-radius sphere


def test_distance_of_one_degree_of_latitude():
    assert distance_mi(LatLon(0, 0), LatLon(1, 0)) == pytest.approx(MILES_PER_DEGREE_LAT, abs=0.01)


def test_distance_between_chicago_and_denver():
    chicago, denver = LatLon(41.8781, -87.6298), LatLon(39.7392, -104.9903)

    assert distance_mi(chicago, denver) == pytest.approx(920, abs=2)


def test_distance_to_itself_is_zero():
    assert distance_mi(LatLon(40, -100), LatLon(40, -100)) == 0


@pytest.mark.parametrize(
    ("to", "expected"),
    [(LatLon(1, 0), 0), (LatLon(0, 1), 90), (LatLon(-1, 0), 180), (LatLon(0, -1), 270)],
)
def test_bearing_points_along_compass_directions(to, expected):
    assert bearing_deg(LatLon(0, 0), to) == pytest.approx(expected)


def test_offset_point_moves_the_given_distance_along_the_bearing():
    start = LatLon(40, -100)

    moved = offset_point(start, 90, 50)

    assert distance_mi(start, moved) == pytest.approx(50, rel=1e-6)
    assert bearing_deg(start, moved) == pytest.approx(90, abs=0.5)


def test_offset_point_north_by_one_degree_of_latitude():
    moved = offset_point(LatLon(0, 0), 0, MILES_PER_DEGREE_LAT)

    assert moved.lat == pytest.approx(1, abs=1e-3)
    assert moved.lon == pytest.approx(0, abs=1e-9)


# ── Simplification ──


def test_simplify_drops_points_on_a_straight_line():
    points = [LatLon(40, -100 + i * 0.01) for i in range(50)]

    assert simplify(points, tolerance_mi=0.01) == [0, 49]


def test_simplify_keeps_a_bend_beyond_the_tolerance():
    points = [LatLon(40, -100), LatLon(40.01, -99.95), LatLon(40, -99.9)]  # bend of about 0.7 mi

    assert simplify(points, tolerance_mi=0.1) == [0, 1, 2]


def test_simplify_drops_a_wiggle_within_the_tolerance():
    points = [LatLon(40, -100), LatLon(40.0001, -99.95), LatLon(40, -99.9)]  # about 40 ft

    assert simplify(points, tolerance_mi=0.02) == [0, 2]


def test_simplify_keeps_every_point_of_a_short_line():
    assert simplify([LatLon(40, -100), LatLon(41, -100)], tolerance_mi=1) == [0, 1]
    assert simplify([LatLon(40, -100)], tolerance_mi=1) == [0]


def test_simplify_keeps_the_far_point_of_a_loop_back_to_the_start():
    points = [LatLon(40, -100), LatLon(40, -99.9), LatLon(40.1, -99.9), LatLon(40, -100)]

    assert simplify(points, tolerance_mi=0.1) == [0, 1, 2, 3]
