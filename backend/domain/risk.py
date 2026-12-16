"""Weather risk rules for a checkpoint: thresholds and load rules as one table, and classifiers."""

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

    key: str  # the Forecast field it reads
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
            key="wind_mph",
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
            key="rain_in_hr",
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
            key="snow_in_hr",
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
