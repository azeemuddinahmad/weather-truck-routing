"""Route recommendation: fully checked routes first, then by risk miles, average risk, trip time."""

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
    incomplete_weather: bool  # true when every route, the recommended one too, has Unknown miles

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


def _round_up_tenth(miles: float) -> float:
    # Rounds up so any distance counts and shows; rounding first drops float noise.
    return math.ceil(round(miles * 10, 6)) / 10


def _miles_at(level: RiskLevel) -> Callable[[RouteScore], float]:
    return lambda score: _round_up_tenth(score.miles_by_level[level])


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


_INCOMPLETE_WEATHER = "; incomplete weather: every route has Unknown miles"


def rank_routes(scores: Sequence[RouteScore]) -> Ranking:
    """rank_routes puts fully checked routes first, then orders by each criterion in turn.

    Full ties keep the listed order.
    """
    if not scores:
        raise ValueError("no routes to rank")
    keys = [
        (_has_unknown(score), *(criterion.value(score) for criterion in _CRITERIA))
        for score in scores
    ]
    order = tuple(sorted(range(len(scores)), key=lambda i: keys[i]))
    best = scores[order[0]]
    reason = _reason(best, scores[order[1]]) if len(order) > 1 else "Only one route found"

    # Routes with Unknown miles sort last, so the best one has them only if every route does.
    incomplete = _has_unknown(best)
    return Ranking(order, reason + _INCOMPLETE_WEATHER if incomplete else reason, incomplete)


def _has_unknown(score: RouteScore) -> bool:
    return score.unknown_miles > 0


def _reason(best: RouteScore, runner_up: RouteScore) -> str:
    if _has_unknown(best) != _has_unknown(runner_up):
        ours, theirs = _round_up_tenth(best.unknown_miles), _round_up_tenth(runner_up.unknown_miles)
        return f"Complete weather: {_show_miles(ours)} vs {_show_miles(theirs)} Unknown"
    for criterion in _CRITERIA:
        ours, theirs = criterion.value(best), criterion.value(runner_up)
        if ours != theirs:
            return f"{criterion.label}: {criterion.show(ours)} vs {criterion.show(theirs)}"
    return "Tied on every criterion with the next route; kept the first listed"
