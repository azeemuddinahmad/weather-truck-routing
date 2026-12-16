from datetime import UTC, datetime, timedelta

import pytest

from domain.checkpoints import sample_checkpoints
from domain.geo import METERS_PER_MILE, LatLon, offset_point
from domain.route import Anchor, build_route
from domain.schedule import HOUR, MINUTE, RestKind, plan_schedule

DEPARTURE = datetime(2026, 12, 16, 8, 0, tzinfo=UTC)
START = LatLon(40, -100)


def east(miles, mph=60):
    """east is a straight route due east of START, driven at a steady speed."""
    end = offset_point(START, 90, miles)
    return build_route([START, end], [Anchor(1, miles * METERS_PER_MILE, miles / mph * HOUR)])


def sample(route, interval):
    return sample_checkpoints(route, plan_schedule(DEPARTURE, route.profile()), interval)


def at(minutes):
    return DEPARTURE + timedelta(minutes=minutes)


@pytest.mark.parametrize(
    ("miles", "interval", "expected"),
    [
        (60, 25, [0, 25, 50, 60]),
        (60, 10, [0, 10, 20, 30, 40, 50, 60]),
        (120, 50, [0, 50, 100, 120]),
        (8, 25, [0, 8]),
    ],
)
def test_checkpoints_every_interval_plus_the_destination(miles, interval, expected):
    checkpoints = sample(east(miles), interval)

    assert [round(checkpoint.mile, 6) for checkpoint in checkpoints] == expected


def test_a_final_short_segment_is_kept():
    checkpoints = sample(east(51), 25)

    assert [round(checkpoint.mile, 6) for checkpoint in checkpoints] == [0, 25, 50, 51]
    assert checkpoints[-1].eta == at(51)


def test_destination_on_an_interval_is_not_repeated():
    checkpoints = sample(east(50), 25)

    assert [round(checkpoint.mile, 6) for checkpoint in checkpoints] == [0, 25, 50]


def test_destination_a_hair_past_an_interval_is_not_a_separate_checkpoint():
    checkpoints = sample(east(50 + 1e-9), 25)

    assert len(checkpoints) == 3
    assert checkpoints[-1].mile == pytest.approx(50)


def test_checkpoints_carry_position_driving_time_and_eta():
    route = east(60)

    checkpoints = sample(route, 25)

    middle = route.at_mile(25)
    assert (checkpoints[1].lat, checkpoints[1].lon) == (middle.lat, middle.lon)
    assert checkpoints[1].driving_s == pytest.approx(25 * MINUTE)
    assert [checkpoint.eta for checkpoint in checkpoints] == [at(0), at(25), at(50), at(60)]


def test_eta_follows_speed_changes_along_the_route():
    end = offset_point(START, 90, 60)
    middle = offset_point(START, 90, 30)
    route = build_route(
        [START, middle, end],
        [Anchor(1, 30 * METERS_PER_MILE, 1 * HOUR), Anchor(2, 60 * METERS_PER_MILE, 90 * MINUTE)],
    )

    checkpoints = sample(route, 25)

    assert [checkpoint.eta for checkpoint in checkpoints] == [at(0), at(50), at(80), at(90)]


def test_a_rest_stop_between_checkpoints_delays_every_later_eta():
    route = east(600)  # 10 h of driving: a 30-min break after 8 h, at mile 480
    schedule = plan_schedule(DEPARTURE, route.profile())
    assert [(stop.kind, stop.mile) for stop in schedule.rest_stops] == [(RestKind.BREAK, 480)]

    checkpoints = sample_checkpoints(route, schedule, 50)

    by_mile = {round(checkpoint.mile): checkpoint.eta for checkpoint in checkpoints}
    assert by_mile[450] == at(450)
    assert by_mile[500] == at(500 + 30)
    assert by_mile[600] == at(600 + 30)


def test_a_checkpoint_where_a_rest_starts_gets_its_arrival_time():
    route = east(600)

    checkpoints = sample(route, 10)

    by_mile = {round(checkpoint.mile): checkpoint.eta for checkpoint in checkpoints}
    assert by_mile[480] == at(480)
    assert by_mile[490] == at(490 + 30)


def test_a_zero_length_route_has_one_checkpoint():
    route = build_route([START, START], [Anchor(1, 0, 0)])

    checkpoints = sample(route, 25)

    assert [(checkpoint.mile, checkpoint.eta) for checkpoint in checkpoints] == [(0, DEPARTURE)]


@pytest.mark.parametrize("interval", [0, -10])
def test_interval_must_be_positive(interval):
    with pytest.raises(ValueError, match="interval"):
        sample(east(60), interval)
