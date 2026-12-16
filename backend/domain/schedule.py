"""Simplified truck drivers' hours: turns cumulative driving time into clock time and rests."""

from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum

HOUR = 3600
MINUTE = 60


@dataclass(frozen=True, slots=True)
class HoursRules:
    """HoursRules are the simplified hours-of-service limits, in seconds."""

    break_after_driving_s: float = 8 * HOUR
    break_s: float = 30 * MINUTE
    max_driving_s: float = 11 * HOUR  # per shift
    # From coming on duty, breaks included; with only one 30-min break a shift lasts 11.5 h,
    # so this binds only if break or other on-duty time grows.
    duty_window_s: float = 14 * HOUR
    off_duty_s: float = 10 * HOUR


HOURS_RULES = HoursRules()


class RestKind(StrEnum):
    """RestKind tells a short break from a full off-duty rest."""

    BREAK = "break"
    OFF_DUTY = "off_duty"


@dataclass(frozen=True, slots=True)
class ProfilePoint:
    """ProfilePoint is a point along the route by cumulative driving time and miles."""

    driving_s: float
    mile: float


@dataclass(frozen=True, slots=True)
class RestStop:
    """RestStop is a break or off-duty rest the truck takes at `mile`."""

    kind: RestKind
    start: datetime
    end: datetime
    mile: float
    driving_s: float  # cumulative driving time when it begins


@dataclass(frozen=True, slots=True)
class DrivingSchedule:
    """DrivingSchedule maps cumulative driving time to clock time around its rest stops."""

    departure: datetime
    total_driving_s: float
    rest_stops: tuple[RestStop, ...]

    @property
    def arrival(self) -> datetime:
        """arrival is the ETA at the destination."""
        return self.eta(self.total_driving_s)

    @property
    def trip_s(self) -> float:
        """trip_s is the total trip time: driving plus every rest."""
        return (self.arrival - self.departure).total_seconds()

    def eta(self, driving_s: float) -> datetime:
        """eta is when the truck has driven `driving_s`, before any rest that starts there."""
        if not 0 <= driving_s <= self.total_driving_s:
            raise ValueError(f"driving_s {driving_s} is outside 0 to {self.total_driving_s}")
        rested = sum(
            (stop.end - stop.start for stop in self.rest_stops if stop.driving_s < driving_s),
            timedelta(),
        )
        return self.departure + timedelta(seconds=driving_s) + rested


def plan_schedule(
    departure: datetime, profile: Sequence[ProfilePoint], rules: HoursRules = HOURS_RULES
) -> DrivingSchedule:
    """plan_schedule places breaks and off-duty rests along a route driven from `departure`.

    The driver comes on duty at departure; no rest is added once the destination is reached.
    """
    if not profile:
        raise ValueError("profile needs at least one point")
    total = profile[-1].driving_s
    stops: list[RestStop] = []
    driven = elapsed = 0.0  # driving and clock seconds since departure
    on_duty_at = shift_driving = 0.0

    while True:
        shift_room = min(
            rules.max_driving_s - shift_driving, rules.duty_window_s - (elapsed - on_duty_at)
        )
        # Every stint ends in a rest, and any rest restarts the 8-hour break clock.
        room = max(min(rules.break_after_driving_s, shift_room), 0)
        if total - driven <= room:
            return DrivingSchedule(departure, total, tuple(stops))

        driven += room
        elapsed += room
        shift_driving += room
        # When both limits are hit together, the off-duty rest also counts as the break.
        shift_over = shift_room <= rules.break_after_driving_s
        kind, rest_s = (
            (RestKind.OFF_DUTY, rules.off_duty_s) if shift_over else (RestKind.BREAK, rules.break_s)
        )
        start = departure + timedelta(seconds=elapsed)
        end = start + timedelta(seconds=rest_s)
        stops.append(RestStop(kind, start, end, _mile_at(profile, driven), driven))
        elapsed += rest_s
        if shift_over:
            on_duty_at, shift_driving = elapsed, 0.0


def _mile_at(profile: Sequence[ProfilePoint], driving_s: float) -> float:
    i = bisect_left(profile, driving_s, key=lambda point: point.driving_s)
    after = profile[i]
    if i == 0 or after.driving_s == driving_s:
        return after.mile
    before = profile[i - 1]
    share = (driving_s - before.driving_s) / (after.driving_s - before.driving_s)
    return before.mile + (after.mile - before.mile) * share
