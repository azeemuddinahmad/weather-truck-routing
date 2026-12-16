import json
from pathlib import Path

import pytest

from domain.risk import CheckpointRisk, Forecast, RiskLevel, classify_checkpoint

# The TypeScript classifier runs the same file, so both sides must agree on every case.
GOLDEN_CASES = Path(__file__).resolve().parents[3] / "shared" / "risk-golden-cases.json"
CASES = json.loads(GOLDEN_CASES.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
def test_golden_case(case):
    forecast = Forecast(**case["forecast"]) if case["forecast"] is not None else None

    risk = classify_checkpoint(forecast, case["load_lb"])

    assert risk == CheckpointRisk(
        level=RiskLevel(case["level"]),
        reason=case["reason"],
        load_rule_applied=case["load_rule_applied"],
    )


def test_golden_case_names_are_unique():
    names = [case["name"] for case in CASES]

    assert len(names) == len(set(names))
