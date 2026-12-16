"""Checkpoint sampling: where along a route the weather is checked, and the truck's ETA there."""

from dataclasses import dataclass
from datetime import datetime

from domain.geo import LatLon
from domain.route import Route
from domain.schedule import DrivingSchedule


@dataclass(frozen=True, slots=True)
class Checkpoint:
    """Checkpoint is a point where the weather is checked at the truck's ETA."""

    mile: float
    lat: float
    lon: float
    eta: datetime  # rests included; arrival time if a rest starts here

    @property
    def latlon(self) -> LatLon:
        """latlon is the checkpoint's position."""
        return LatLon(self.lat, self.lon)


def sample_checkpoints(
    route: Route, schedule: DrivingSchedule, interval_mi: float
) -> list[Checkpoint]:
    """sample_checkpoints places checkpoints every `interval_mi` from the start, plus the end."""
    checkpoints = []
    for point in route.every(interval_mi):
        # Float noise mustn't push the last point past the schedule's end.
        driving_s = min(point.driving_s, schedule.total_driving_s)
        checkpoints.append(Checkpoint(point.mile, point.lat, point.lon, schedule.eta(driving_s)))
    return checkpoints
