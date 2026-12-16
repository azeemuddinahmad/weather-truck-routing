import pytest

from domain.risk import RiskLevel
from domain.scoring import CheckpointLevel, Segment, score_route, segments

LOW = RiskLevel.LOW
MODERATE = RiskLevel.MODERATE
HIGH = RiskLevel.HIGH
SEVERE = RiskLevel.SEVERE
NO_TRAVEL = RiskLevel.NO_TRAVEL
UNKNOWN = RiskLevel.UNKNOWN


def route(*points):
    """route builds checkpoints from (mile, level) pairs."""
    return [CheckpointLevel(mile, level) for mile, level in points]


# ── Segments ──


@pytest.mark.parametrize(
    ("start", "end", "level"),
    [
        (LOW, HIGH, HIGH),
        (SEVERE, MODERATE, SEVERE),
        (NO_TRAVEL, LOW, NO_TRAVEL),
        (MODERATE, MODERATE, MODERATE),
    ],
)
def test_segment_counts_at_the_worse_of_its_two_ends(start, end, level):
    assert segments(route((0, start), (10, end))) == [Segment(0, 10, level)]


@pytest.mark.parametrize(
    ("start", "end", "level"),
    [
        (UNKNOWN, UNKNOWN, UNKNOWN),
        (LOW, UNKNOWN, UNKNOWN),
        (UNKNOWN, LOW, UNKNOWN),
        (UNKNOWN, MODERATE, MODERATE),
        (SEVERE, UNKNOWN, SEVERE),
        (UNKNOWN, NO_TRAVEL, NO_TRAVEL),
    ],
)
def test_unknown_end_never_makes_a_segment_low_nor_hides_a_worse_end(start, end, level):
    assert segments(route((0, start), (10, end))) == [Segment(0, 10, level)]


def test_checkpoints_out_of_mile_order_are_rejected():
    with pytest.raises(ValueError):
        segments(route((0, LOW), (20, LOW), (10, LOW)))


# ── Route score ──


def test_score_sums_miles_per_level_and_averages_by_mile():
    checkpoints = route((0, LOW), (25, LOW), (50, MODERATE), (75, SEVERE), (80, LOW))

    score = score_route(checkpoints, trip_s=5400)

    assert score.miles_by_level == {
        LOW: 25,
        MODERATE: 25,
        HIGH: 0,
        SEVERE: 30,
        NO_TRAVEL: 0,
    }
    assert score.unknown_miles == 0
    assert score.average_risk == pytest.approx((0 * 25 + 1 * 25 + 3 * 30) / 80)
    assert score.trip_s == 5400


def test_all_low_route_averages_zero():
    score = score_route(route((0, LOW), (10, LOW), (20, LOW)), trip_s=1200)

    assert score.miles_by_level[LOW] == 20
    assert score.average_risk == 0


def test_no_travel_scores_four():
    score = score_route(route((0, NO_TRAVEL), (10, NO_TRAVEL)), trip_s=600)

    assert score.average_risk == 4


def test_unknown_miles_are_shown_apart_and_left_out_of_the_average():
    checkpoints = route((0, UNKNOWN), (10, UNKNOWN), (20, HIGH), (30, LOW))

    score = score_route(checkpoints, trip_s=1800)

    assert score.unknown_miles == 10
    assert UNKNOWN not in score.miles_by_level
    assert score.miles_by_level[HIGH] == 20
    assert score.average_risk == 2


def test_all_unknown_route_has_no_average():
    score = score_route(route((0, UNKNOWN), (50, UNKNOWN)), trip_s=3000)

    assert score.unknown_miles == 50
    assert sum(score.miles_by_level.values()) == 0
    assert score.average_risk is None


@pytest.mark.parametrize("checkpoints", [[], route((0, HIGH))])
def test_route_without_segments_scores_zero_miles(checkpoints):
    score = score_route(checkpoints, trip_s=0)

    assert sum(score.miles_by_level.values()) == 0
    assert score.unknown_miles == 0
    assert score.average_risk is None


def test_final_short_segment_counts_its_own_length():
    score = score_route(route((0, LOW), (25, LOW), (27.5, SEVERE)), trip_s=1650)

    assert score.miles_by_level[SEVERE] == pytest.approx(2.5)
    assert score.miles_by_level[LOW] == 25
