"""Checkpoint sampling: where along a route the weather is checked, and the truck's ETA there."""

import math
from dataclasses import dataclass
from datetime import datetime

from domain.route import Route
from domain.schedule import DrivingSchedule

# Keeps float noise in a route's length from adding a checkpoint a hair from the last interval.
_SAME_MILE = 1e-6


@dataclass(frozen=True, slots=True)
class Checkpoint:
    """Checkpoint is a point where the weather is checked at the truck's ETA."""

    mile: float
    lat: float
    lon: float
    driving_s: float  # cumulative driving time, rests excluded
    eta: datetime  # rests included; arrival time if a rest starts here


def sample_checkpoints(
    route: Route, schedule: DrivingSchedule, interval_mi: float
) -> list[Checkpoint]:
    """sample_checkpoints places checkpoints every `interval_mi` from the start, plus the end."""
    if interval_mi <= 0:
        raise ValueError(f"interval {interval_mi} must be positive")
    total = route.distance_mi
    count = math.ceil((total - _SAME_MILE) / interval_mi)
    miles = [i * interval_mi for i in range(count)] + [total]

    checkpoints = []
    for mile in miles:
        point = route.at_mile(mile)
        driving_s = min(point.driving_s, schedule.total_driving_s)
        checkpoints.append(
            Checkpoint(mile, point.lat, point.lon, driving_s, schedule.eta(driving_s))
        )
    return checkpoints
