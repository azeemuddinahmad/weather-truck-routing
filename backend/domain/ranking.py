"""Route recommendation: ranks scored routes by risk miles, then average risk, then trip time."""

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from domain.risk import RiskLevel
from domain.scoring import RouteScore


@dataclass(frozen=True, slots=True)
class Ranking:
    """Ranking orders routes safest first, with the reason the first beat the second."""

    order: tuple[int, ...]  # indexes into the ranked scores, recommended first
    reason: str

    @property
    def recommended(self) -> int:
        """recommended is the index of the safest route."""
        return self.order[0]


@dataclass(frozen=True, slots=True)
class _Criterion:
    label: str
    # Values are rounded to what the reason shows, so routes that look tied are tied.
    value: Callable[[RouteScore], float]
    show: Callable[[float], str]


def _miles_at(level: RiskLevel) -> Callable[[RouteScore], float]:
    # Rounds up to 0.1 mi so any hazard distance counts; rounding first drops float noise.
    return lambda score: math.ceil(round(score.miles_by_level[level] * 10, 6)) / 10


def _average(score: RouteScore) -> float:
    # No known mile means no evidence of safety, so it ranks after any known average.
    return math.inf if score.average_risk is None else round(score.average_risk, 2)


def _trip_minutes(score: RouteScore) -> float:
    return round(score.trip_s / 60)


def _show_miles(miles: float) -> str:
    return f"{miles:.1f} mi"


def _show_average(average: float) -> str:
    return "unknown" if math.isinf(average) else f"{average:.2f}"


def _show_minutes(minutes: float) -> str:
    hours, rest = divmod(int(minutes), 60)
    return f"{hours} h {rest:02d} min"


_CRITERIA = (
    _Criterion("Fewest No Travel miles", _miles_at(RiskLevel.NO_TRAVEL), _show_miles),
    _Criterion("Fewest Severe miles", _miles_at(RiskLevel.SEVERE), _show_miles),
    _Criterion("Fewest High miles", _miles_at(RiskLevel.HIGH), _show_miles),
    _Criterion("Lowest average risk", _average, _show_average),
    _Criterion("Shortest total trip time", _trip_minutes, _show_minutes),
)


def rank_routes(scores: Sequence[RouteScore]) -> Ranking:
    """rank_routes orders routes by each criterion in turn; full ties keep the listed order."""
    if not scores:
        raise ValueError("no routes to rank")
    keys = [tuple(criterion.value(score) for criterion in _CRITERIA) for score in scores]
    order = tuple(sorted(range(len(scores)), key=lambda i: keys[i]))
    if len(order) == 1:
        return Ranking(order, "Only one route found")

    best, runner_up = keys[order[0]], keys[order[1]]
    for criterion, ours, theirs in zip(_CRITERIA, best, runner_up, strict=True):
        if ours != theirs:
            values = f"{criterion.show(ours)} vs {criterion.show(theirs)}"
            return Ranking(order, f"{criterion.label}: {values}")
    return Ranking(order, "Tied on every criterion with the next route; kept the first listed")
