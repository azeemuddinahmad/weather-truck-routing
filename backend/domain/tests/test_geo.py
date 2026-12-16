import pytest

from domain.geo import LatLon, bearing_deg, distance_mi, offset_point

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
