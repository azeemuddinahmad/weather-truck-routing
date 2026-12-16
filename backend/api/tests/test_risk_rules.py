from domain.risk import RISK_RULES


def test_risk_rules_list_levels_with_labels_and_scores(client):
    response = client.get("/api/risk-rules")

    assert response.status_code == 200
    assert response.json()["levels"] == [
        {"level": "low", "label": "Low", "score": 0},
        {"level": "moderate", "label": "Moderate", "score": 1},
        {"level": "high", "label": "High", "score": 2},
        {"level": "severe", "label": "Severe", "score": 3},
        {"level": "no_travel", "label": "No Travel", "score": 4},
        {"level": "unknown", "label": "Unknown", "score": None},
    ]


def test_risk_rules_carry_the_whole_table(client):
    body = client.get("/api/risk-rules").json()

    wind = body["conditions"][0]
    assert wind["forecast_field"] == "wind_mph"
    assert wind["label"] == "Wind"
    assert wind["unit"] == "mph"
    assert wind["bands"][0] == {"level": "moderate", "threshold": 25, "inclusive": True}
    assert [condition["forecast_field"] for condition in body["conditions"]] == [
        condition.forecast_field for condition in RISK_RULES.conditions
    ]
    assert body["conditions"][1]["bands"][-1] == {
        "level": "no_travel",
        "threshold": 1.0,
        "inclusive": False,
    }
    assert body["load_rules"] == [
        {"wind_min_mph": 45, "wind_below_mph": 55, "over_lb": 30_000, "level": "no_travel"},
        {"wind_min_mph": 35, "wind_below_mph": 45, "over_lb": 40_000, "level": "severe"},
    ]


def test_risk_rules_reject_post(client):
    assert client.post("/api/risk-rules").status_code == 405
