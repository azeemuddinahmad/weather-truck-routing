import pytest

from domain.ranking import rank_routes
from domain.risk import RiskLevel
from domain.schedule import HOUR, MINUTE
from domain.scoring import RouteScore

INCOMPLETE = "; incomplete weather: every route has Unknown miles"


def score(no_travel=0.0, severe=0.0, high=0.0, average=1.0, trip_s=20 * HOUR, unknown=0.0):
    """score builds a route score from the fields ranking reads; the rest of the route is Low."""
    return RouteScore(
        miles_by_level={
            RiskLevel.LOW: 100.0,
            RiskLevel.MODERATE: 0.0,
            RiskLevel.HIGH: high,
            RiskLevel.SEVERE: severe,
            RiskLevel.NO_TRAVEL: no_travel,
        },
        unknown_miles=unknown,
        average_risk=average,
        trip_s=trip_s,
    )


# ── One test per deciding criterion ──


def test_fewest_no_travel_miles_decides_first():
    ranking = rank_routes([score(no_travel=10, severe=0), score(no_travel=0, severe=50)])

    assert ranking.order == (1, 0)
    assert ranking.recommended == 1
    assert ranking.reason == "Fewest No Travel miles: 0.0 mi vs 10.0 mi"


def test_fewest_severe_miles_decides_when_no_travel_ties():
    ranking = rank_routes([score(severe=8, high=0), score(severe=3.2, high=90)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Fewest Severe miles: 3.2 mi vs 8.0 mi"


def test_fewest_high_miles_decides_when_severe_ties():
    ranking = rank_routes([score(high=12.5, average=0.5), score(high=4, average=2.5)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Fewest High miles: 4.0 mi vs 12.5 mi"


def test_lowest_average_risk_decides_when_high_ties():
    ranking = rank_routes([score(average=1.2, trip_s=10 * HOUR), score(average=0.85)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Lowest average risk: 0.85 vs 1.20"


def test_shortest_trip_time_decides_last():
    slow = score(trip_s=27 * HOUR + 2 * MINUTE)
    fast = score(trip_s=26 * HOUR + 15 * MINUTE)

    ranking = rank_routes([slow, fast])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Shortest total trip time: 26 h 15 min vs 27 h 02 min"


def test_full_tie_keeps_the_listed_order():
    ranking = rank_routes([score(), score(), score()])

    assert ranking.order == (0, 1, 2)
    assert ranking.reason == "Tied on every criterion with the next route; kept the first listed"


# ── Edges ──


def test_three_routes_are_ordered_and_the_reason_compares_the_top_two():
    ranking = rank_routes([score(severe=5), score(no_travel=1), score(severe=2)])

    assert ranking.order == (2, 0, 1)
    assert ranking.reason == "Fewest Severe miles: 2.0 mi vs 5.0 mi"


def test_differences_smaller_than_shown_count_as_ties():
    a = score(severe=3.01, trip_s=10 * HOUR + 20)
    b = score(severe=3.04, average=0.9, trip_s=10 * HOUR + 10)

    ranking = rank_routes([a, b])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Lowest average risk: 0.90 vs 1.00"


def test_any_hazard_distance_rounds_up_so_it_never_ties_with_none():
    ranking = rank_routes([score(no_travel=0.03), score(no_travel=0)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Fewest No Travel miles: 0.0 mi vs 0.1 mi"


def test_float_noise_does_not_round_miles_up():
    ranking = rank_routes([score(severe=1.1 * 10 / 10 + 1e-12, average=2), score(severe=1.1)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Lowest average risk: 1.00 vs 2.00"


def test_unknown_average_ranks_after_any_known_average():
    ranking = rank_routes([score(average=None), score(average=3.5)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Lowest average risk: 3.50 vs unknown"


def test_single_route_is_recommended_alone():
    ranking = rank_routes([score()])

    assert ranking.order == (0,)
    assert ranking.reason == "Only one route found"


def test_no_routes_is_rejected():
    with pytest.raises(ValueError):
        rank_routes([])


# ── Unknown miles ──


def test_partly_unknown_route_ranks_after_a_fully_checked_route_with_high_miles():
    ranking = rank_routes([score(unknown=10), score(high=5, average=2)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Complete weather: 0.0 mi vs 10.0 mi Unknown"
    assert not ranking.incomplete_weather


def test_partly_unknown_routes_keep_the_normal_order_among_themselves():
    routes = [score(unknown=5, severe=3), score(high=50), score(unknown=40, severe=1)]

    ranking = rank_routes(routes)

    assert ranking.order == (1, 2, 0)
    assert not ranking.incomplete_weather


def test_any_unknown_distance_counts_as_incomplete():
    ranking = rank_routes([score(unknown=0.03), score(severe=5)])

    assert ranking.order == (1, 0)
    assert ranking.reason == "Complete weather: 0.0 mi vs 0.1 mi Unknown"


def test_every_route_with_unknown_miles_sets_the_incomplete_weather_warning():
    ranking = rank_routes([score(unknown=5, severe=3), score(unknown=40, severe=1)])

    assert ranking.order == (1, 0)
    assert ranking.incomplete_weather
    assert ranking.reason == "Fewest Severe miles: 1.0 mi vs 3.0 mi" + INCOMPLETE


def test_single_route_with_unknown_miles_sets_the_warning():
    ranking = rank_routes([score(unknown=5)])

    assert ranking.incomplete_weather
    assert ranking.reason == "Only one route found" + INCOMPLETE


def test_fully_checked_routes_carry_no_warning():
    ranking = rank_routes([score(severe=2), score(severe=1)])

    assert not ranking.incomplete_weather
    assert ranking.reason == "Fewest Severe miles: 1.0 mi vs 2.0 mi"
