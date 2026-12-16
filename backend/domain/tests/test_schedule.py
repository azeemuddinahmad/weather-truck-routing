from datetime import UTC, datetime, timedelta

import pytest

from domain.schedule import HoursRules, ProfilePoint, RestKind, plan_schedule

HOUR = 3600
MINUTE = 60
DEPARTURE = datetime(2026, 12, 16, 8, 0, tzinfo=UTC)
BREAK, OFF_DUTY = RestKind.BREAK, RestKind.OFF_DUTY


def steady(driving_s, mph=60):
    """steady is a route driven at a constant speed."""
    return [ProfilePoint(0, 0), ProfilePoint(driving_s, driving_s / HOUR * mph)]


def at(seconds):
    return DEPARTURE + timedelta(seconds=seconds)


def stops(schedule):
    """stops flattens rest stops to (kind, start, end, mile, driving_s) for comparison."""
    return [
        (stop.kind, stop.start, stop.end, round(stop.mile, 6), stop.driving_s)
        for stop in schedule.rest_stops
    ]


# ── Short trips ──


def test_short_trip_has_no_rest_stops():
    schedule = plan_schedule(DEPARTURE, steady(3 * HOUR))

    assert schedule.rest_stops == ()
    assert schedule.arrival == at(3 * HOUR)
    assert schedule.trip_s == 3 * HOUR
    assert schedule.eta(90 * MINUTE) == at(90 * MINUTE)


def test_trip_of_exactly_8_hours_needs_no_break():
    schedule = plan_schedule(DEPARTURE, steady(8 * HOUR))

    assert schedule.rest_stops == ()
    assert schedule.arrival == at(8 * HOUR)


def test_zero_length_trip_arrives_at_departure():
    schedule = plan_schedule(DEPARTURE, [ProfilePoint(0, 0)])

    assert schedule.rest_stops == ()
    assert schedule.arrival == DEPARTURE
    assert schedule.trip_s == 0


# ── One-day trips ──


def test_30_minute_break_comes_after_8_hours_of_driving():
    schedule = plan_schedule(DEPARTURE, steady(8 * HOUR + MINUTE))

    assert stops(schedule) == [(BREAK, at(8 * HOUR), at(8.5 * HOUR), 480, 8 * HOUR)]
    assert schedule.arrival == at(8.5 * HOUR + MINUTE)


def test_trip_of_exactly_11_hours_ends_without_off_duty():
    schedule = plan_schedule(DEPARTURE, steady(11 * HOUR))

    assert stops(schedule) == [(BREAK, at(8 * HOUR), at(8.5 * HOUR), 480, 8 * HOUR)]
    assert schedule.arrival == at(11.5 * HOUR)
    assert schedule.trip_s == 11.5 * HOUR


def test_driving_stops_at_11_hours_for_10_hours_off():
    schedule = plan_schedule(DEPARTURE, steady(11 * HOUR + MINUTE))

    assert stops(schedule) == [
        (BREAK, at(8 * HOUR), at(8.5 * HOUR), 480, 8 * HOUR),
        (OFF_DUTY, at(11.5 * HOUR), at(21.5 * HOUR), 660, 11 * HOUR),
    ]
    assert schedule.arrival == at(21.5 * HOUR + MINUTE)


# ── Multi-day trips ──


def test_multi_day_trip_repeats_break_and_off_duty_each_shift():
    schedule = plan_schedule(DEPARTURE, steady(30 * HOUR))

    assert stops(schedule) == [
        (BREAK, at(8 * HOUR), at(8.5 * HOUR), 480, 8 * HOUR),
        (OFF_DUTY, at(11.5 * HOUR), at(21.5 * HOUR), 660, 11 * HOUR),
        (BREAK, at(29.5 * HOUR), at(30 * HOUR), 1140, 19 * HOUR),
        (OFF_DUTY, at(33 * HOUR), at(43 * HOUR), 1320, 22 * HOUR),
    ]
    assert schedule.arrival == at(51 * HOUR)
    assert schedule.trip_s == 51 * HOUR


def test_eta_on_day_two_includes_every_earlier_rest():
    schedule = plan_schedule(DEPARTURE, steady(30 * HOUR))

    assert schedule.eta(12 * HOUR) == at(22.5 * HOUR)


# ── 14-hour duty window ──


def test_driving_stops_when_14_hours_have_passed_since_coming_on_duty():
    # A 4 h break makes the window bind first: on duty at 0, break 8–12, window ends at 14.
    rules = HoursRules(break_s=4 * HOUR)

    schedule = plan_schedule(DEPARTURE, steady(12 * HOUR), rules)

    assert stops(schedule) == [
        (BREAK, at(8 * HOUR), at(12 * HOUR), 480, 8 * HOUR),
        (OFF_DUTY, at(14 * HOUR), at(24 * HOUR), 600, 10 * HOUR),
    ]
    assert schedule.arrival == at(26 * HOUR)


def test_duty_window_restarts_after_off_duty():
    rules = HoursRules(break_s=4 * HOUR)

    schedule = plan_schedule(DEPARTURE, steady(20 * HOUR), rules)

    assert [stop.driving_s for stop in schedule.rest_stops] == [8 * HOUR, 10 * HOUR, 18 * HOUR]
    assert schedule.rest_stops[2].start == at(32 * HOUR)


def test_window_ending_during_a_break_starts_off_duty_right_after_it():
    rules = HoursRules(break_s=7 * HOUR)

    schedule = plan_schedule(DEPARTURE, steady(9 * HOUR), rules)

    assert stops(schedule) == [
        (BREAK, at(8 * HOUR), at(15 * HOUR), 480, 8 * HOUR),
        (OFF_DUTY, at(15 * HOUR), at(25 * HOUR), 480, 8 * HOUR),
    ]


def test_hitting_the_break_and_shift_limits_together_takes_only_off_duty():
    rules = HoursRules(max_driving_s=8 * HOUR)

    schedule = plan_schedule(DEPARTURE, steady(9 * HOUR), rules)

    assert stops(schedule) == [(OFF_DUTY, at(8 * HOUR), at(18 * HOUR), 480, 8 * HOUR)]


# ── ETAs and miles ──


def test_eta_at_a_rest_boundary_is_the_arrival_before_resting():
    schedule = plan_schedule(DEPARTURE, steady(9 * HOUR))

    assert schedule.eta(8 * HOUR) == at(8 * HOUR)
    assert schedule.eta(8 * HOUR + 1) == at(8.5 * HOUR + 1)


@pytest.mark.parametrize("driving_s", [-1, 3 * HOUR + 1])
def test_eta_outside_the_trip_is_rejected(driving_s):
    schedule = plan_schedule(DEPARTURE, steady(3 * HOUR))

    with pytest.raises(ValueError):
        schedule.eta(driving_s)


def test_rest_stop_mile_is_interpolated_along_an_uneven_profile():
    profile = [ProfilePoint(0, 0), ProfilePoint(4 * HOUR, 300), ProfilePoint(10 * HOUR, 600)]

    schedule = plan_schedule(DEPARTURE, profile)

    assert schedule.rest_stops[0].mile == pytest.approx(500)


def test_rest_stop_on_a_profile_point_takes_its_mile():
    profile = [ProfilePoint(0, 0), ProfilePoint(8 * HOUR, 410), ProfilePoint(9 * HOUR, 470)]

    schedule = plan_schedule(DEPARTURE, profile)

    assert schedule.rest_stops[0].mile == 410


def test_empty_profile_is_rejected():
    with pytest.raises(ValueError):
        plan_schedule(DEPARTURE, [])
