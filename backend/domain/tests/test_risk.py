import pytest

from domain.risk import (
    RISK_RULES,
    RiskLevel,
    classify_rain,
    classify_snow,
    classify_wind,
)

LOW = RiskLevel.LOW
MODERATE = RiskLevel.MODERATE
HIGH = RiskLevel.HIGH
SEVERE = RiskLevel.SEVERE
NO_TRAVEL = RiskLevel.NO_TRAVEL


@pytest.mark.parametrize(
    ("mph", "level"),
    [
        (0, LOW),
        (24.99, LOW),
        (25, MODERATE),
        (34.99, MODERATE),
        (35, HIGH),
        (44.99, HIGH),
        (45, SEVERE),
        (54.99, SEVERE),
        (55, NO_TRAVEL),
        (90, NO_TRAVEL),
    ],
)
def test_classify_wind_at_each_threshold_edge(mph, level):
    assert classify_wind(mph) == level


@pytest.mark.parametrize(
    ("in_hr", "level"),
    [
        (0, LOW),
        (0.099, LOW),
        (0.10, MODERATE),
        (0.249, MODERATE),
        (0.25, HIGH),
        (0.499, HIGH),
        (0.50, SEVERE),
        (1.00, SEVERE),
        (1.001, NO_TRAVEL),
    ],
)
def test_classify_rain_at_each_threshold_edge(in_hr, level):
    assert classify_rain(in_hr) == level


@pytest.mark.parametrize(
    ("in_hr", "level"),
    [
        (0, LOW),
        (0.499, LOW),
        (0.5, MODERATE),
        (0.999, MODERATE),
        (1.0, HIGH),
        (1.999, HIGH),
        (2.0, SEVERE),
        (3.0, SEVERE),
        (3.001, NO_TRAVEL),
    ],
)
def test_classify_snow_at_each_threshold_edge(in_hr, level):
    assert classify_snow(in_hr) == level


def test_every_condition_lists_its_bands_from_mildest_to_worst():
    for condition in RISK_RULES.conditions:
        levels = [band.level for band in condition.bands]
        thresholds = [band.threshold for band in condition.bands]

        assert levels == [MODERATE, HIGH, SEVERE, NO_TRAVEL]
        assert thresholds == sorted(thresholds)


def test_conditions_are_listed_in_tie_break_order():
    assert [condition.key for condition in RISK_RULES.conditions] == [
        "wind_mph",
        "rain_in_hr",
        "snow_in_hr",
    ]
