"""Route scoring: miles at each risk level between checkpoints, and the mile-weighted average."""

from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise

from domain.risk import RISK_SCORES, RiskLevel

# Ranks a segment's two ends: an Unknown end never makes it Low, nor hides a worse known end.
_SEGMENT_ORDER = (
    RiskLevel.LOW,
    RiskLevel.UNKNOWN,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)


@dataclass(frozen=True, slots=True)
class CheckpointLevel:
    """CheckpointLevel is a checkpoint's risk level at its mile marker."""

    mile: float
    level: RiskLevel


@dataclass(frozen=True, slots=True)
class Segment:
    """Segment is the stretch between consecutive checkpoints, at the worse level of its ends."""

    start_mile: float
    end_mile: float
    level: RiskLevel


@dataclass(frozen=True, slots=True)
class RouteScore:
    """RouteScore sums a route's miles by level; Unknown miles stay out of the average."""

    miles_by_level: dict[RiskLevel, float]  # Low through No Travel
    unknown_miles: float
    average_risk: float | None  # Low=0 to No Travel=4; None when no mile has a known level
    trip_s: float  # total trip time, rests included


def segments(checkpoints: Sequence[CheckpointLevel]) -> list[Segment]:
    """segments splits a route at its checkpoints, which must be in mile order."""
    result = []
    for start, end in pairwise(checkpoints):
        if end.mile < start.mile:
            raise ValueError(f"checkpoint at mile {end.mile} comes after mile {start.mile}")
        level = max(start.level, end.level, key=_SEGMENT_ORDER.index)
        result.append(Segment(start.mile, end.mile, level))
    return result


def score_route(checkpoints: Sequence[CheckpointLevel], trip_s: float) -> RouteScore:
    """score_route totals the miles at each level and their mile-weighted average risk."""
    miles: dict[RiskLevel, float] = dict.fromkeys(RiskLevel, 0.0)
    for segment in segments(checkpoints):
        miles[segment.level] += segment.end_mile - segment.start_mile
    unknown_miles = miles.pop(RiskLevel.UNKNOWN)

    known_miles = sum(miles.values())
    weighted = sum(RISK_SCORES[level] * length for level, length in miles.items())
    average_risk = weighted / known_miles if known_miles else None
    return RouteScore(miles, unknown_miles, average_risk, trip_s)
