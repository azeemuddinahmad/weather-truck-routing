"""Weather risk rules for a checkpoint: thresholds and load rules as one table, and classifiers."""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum


class RiskLevel(StrEnum):
    """RiskLevel is a checkpoint or segment's weather risk, from Low to No Travel, or Unknown."""

    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    SEVERE = "severe"
    NO_TRAVEL = "no_travel"
    UNKNOWN = "unknown"

    @property
    def label(self) -> str:
        """label is the level's display name, e.g. "No Travel"."""
        return self.replace("_", " ").title()


# ── Rules table ──

# Scores used for "worst of" and the mile-weighted average; Unknown has none.
RISK_SCORES: dict[RiskLevel, int] = {
    RiskLevel.LOW: 0,
    RiskLevel.MODERATE: 1,
    RiskLevel.HIGH: 2,
    RiskLevel.SEVERE: 3,
    RiskLevel.NO_TRAVEL: 4,
}


@dataclass(frozen=True, slots=True)
class Band:
    """Band says a condition reaches `level` at `threshold` (strictly above it if not inclusive)."""

    level: RiskLevel
    threshold: float
    inclusive: bool = True


@dataclass(frozen=True, slots=True)
class ConditionRule:
    """ConditionRule holds one weather condition's bands; below the first band it is Low."""

    forecast_field: str  # the Forecast field it reads, so a JSON copy of the table can classify
    label: str
    unit: str
    bands: tuple[Band, ...]  # mildest first


@dataclass(frozen=True, slots=True)
class LoadRule:
    """LoadRule raises the wind level to `level` for loads over `over_lb` in a wind range."""

    wind_min_mph: float  # inclusive
    wind_below_mph: float  # exclusive
    over_lb: float  # the load must be strictly heavier
    level: RiskLevel


@dataclass(frozen=True, slots=True)
class RiskRules:
    """RiskRules is the whole risk table: condition bands and the load rules for wind."""

    conditions: tuple[ConditionRule, ...]  # in tie-break order: wind, rain, snow
    load_rules: tuple[LoadRule, ...]


# ≥55 mph is No Travel for any load through the wind bands, so it needs no load rule.
RISK_RULES = RiskRules(
    conditions=(
        ConditionRule(
            forecast_field="wind_mph",
            label="Wind",
            unit="mph",
            bands=(
                Band(RiskLevel.MODERATE, 25),
                Band(RiskLevel.HIGH, 35),
                Band(RiskLevel.SEVERE, 45),
                Band(RiskLevel.NO_TRAVEL, 55),
            ),
        ),
        ConditionRule(
            forecast_field="rain_in_hr",
            label="Rain",
            unit="in/hr",
            bands=(
                Band(RiskLevel.MODERATE, 0.10),
                Band(RiskLevel.HIGH, 0.25),
                Band(RiskLevel.SEVERE, 0.50),
                Band(RiskLevel.NO_TRAVEL, 1.00, inclusive=False),
            ),
        ),
        ConditionRule(
            forecast_field="snow_in_hr",
            label="Snow",
            unit="in/hr",
            bands=(
                Band(RiskLevel.MODERATE, 0.5),
                Band(RiskLevel.HIGH, 1.0),
                Band(RiskLevel.SEVERE, 2.0),
                Band(RiskLevel.NO_TRAVEL, 3.0, inclusive=False),
            ),
        ),
    ),
    load_rules=(
        LoadRule(wind_min_mph=45, wind_below_mph=55, over_lb=30_000, level=RiskLevel.NO_TRAVEL),
        LoadRule(wind_min_mph=35, wind_below_mph=45, over_lb=40_000, level=RiskLevel.SEVERE),
    ),
)

_WIND, _RAIN, _SNOW = RISK_RULES.conditions


# ── Condition classifiers ──


def classify(bands: Sequence[Band], value: float) -> RiskLevel:
    """classify returns the level of the worst band `value` reaches, or Low below them all."""
    level = RiskLevel.LOW
    for band in bands:
        if value > band.threshold or (band.inclusive and value == band.threshold):
            level = band.level
    return level


def classify_wind(mph: float) -> RiskLevel:
    """classify_wind returns the sustained wind's level before any load rule."""
    return classify(_WIND.bands, mph)


def classify_rain(in_hr: float) -> RiskLevel:
    """classify_rain returns the rain rate's level."""
    return classify(_RAIN.bands, in_hr)


def classify_snow(in_hr: float) -> RiskLevel:
    """classify_snow returns the snowfall rate's level."""
    return classify(_SNOW.bands, in_hr)


# ── Checkpoint level ──


@dataclass(frozen=True, slots=True)
class Forecast:
    """Forecast is the weather at a checkpoint's ETA; None marks a reading the provider lacks."""

    wind_mph: float | None  # sustained speed; gusts are shown but never classified
    rain_in_hr: float | None
    snow_in_hr: float | None


@dataclass(frozen=True, slots=True)
class CheckpointRisk:
    """CheckpointRisk is a checkpoint's level with a reason naming the condition that decided it."""

    level: RiskLevel
    reason: str
    load_rule_applied: bool  # true when a load rule raised the wind that decided the level


_UNKNOWN = CheckpointRisk(RiskLevel.UNKNOWN, "Forecast unavailable → Unknown", False)


def classify_checkpoint(forecast: Forecast | None, load_lb: float) -> CheckpointRisk:
    """classify_checkpoint returns the worst of wind (after load rules), rain and snow.

    Ties go to the first of wind, rain, snow; a missing forecast or reading gives Unknown.
    """
    if forecast is None:
        return _UNKNOWN
    wind_mph, rain_in_hr, snow_in_hr = forecast.wind_mph, forecast.rain_in_hr, forecast.snow_in_hr
    if any(_missing(value) for value in (wind_mph, rain_in_hr, snow_in_hr)):
        return _UNKNOWN

    wind_level, raised = _wind_after_load_rules(wind_mph, load_lb)
    candidates = (
        (_WIND, wind_mph, wind_level),
        (_RAIN, rain_in_hr, classify_rain(rain_in_hr)),
        (_SNOW, snow_in_hr, classify_snow(snow_in_hr)),
    )
    condition, value, level = max(candidates, key=lambda candidate: RISK_SCORES[candidate[2]])
    load_rule_applied = raised and condition is _WIND

    load = f" + {_format_number(load_lb)} lb" if load_rule_applied else ""
    reason = f"{condition.label} {_format_number(value)} {condition.unit}{load} → {level.label}"
    return CheckpointRisk(level, reason, load_rule_applied)


def _wind_after_load_rules(mph: float, load_lb: float) -> tuple[RiskLevel, bool]:
    base = classify_wind(mph)
    raised_to = [
        rule.level
        for rule in RISK_RULES.load_rules
        if rule.wind_min_mph <= mph < rule.wind_below_mph and load_lb > rule.over_lb
    ]
    level = max([base, *raised_to], key=lambda candidate: RISK_SCORES[candidate])
    return level, level != base


def _missing(value: float | None) -> bool:
    return value is None or math.isnan(value)


def _format_number(value: float) -> str:
    # Six decimals keep provider readings (2–3 decimals) exact, so a shown value matches its level.
    # TypeScript matches it with toLocaleString("en-US", { maximumFractionDigits: 6 }).
    return f"{value:,.6f}".rstrip("0").rstrip(".")
