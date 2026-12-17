import logging

import pytest

from api import providers
from providers.errors import ProviderError, ProviderRefused
from providers.tomtom import Place
from trips.tests.fakes import FakeTomTom


@pytest.fixture
def search(monkeypatch):
    fake = FakeTomTom(places=[Place("Chicago, IL", 41.883229, -87.632398)])
    monkeypatch.setattr(providers, "tomtom_client", lambda: fake)
    return fake


def test_suggest_returns_places_with_label_and_position(client, search):
    response = client.get("/api/places/suggest", {"q": "  Chicag "})

    assert response.status_code == 200
    assert response.json() == {
        "results": [{"label": "Chicago, IL", "lat": 41.883229, "lon": -87.632398}]
    }
    assert search.queries == ["Chicag"]


@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": " C "}, {"q": "x" * 101}])
def test_suggest_needs_2_to_100_characters(client, search, params):
    response = client.get("/api/places/suggest", params)

    assert response.status_code == 400
    assert "q" in response.json()
    assert search.queries == []


@pytest.mark.parametrize(
    ("error", "status", "level"),
    [(ProviderRefused("busy"), 503, logging.WARNING), (ProviderError("down"), 502, logging.ERROR)],
)
def test_suggest_reports_and_logs_provider_trouble(
    client, monkeypatch, api_log, error, status, level
):
    monkeypatch.setattr(providers, "tomtom_client", lambda: FakeTomTom(places=error))

    response = client.get("/api/places/suggest", {"q": "Chicag"})

    assert response.status_code == status
    assert "error" in response.json()
    assert api_log() == [("api.views", level, f"{type(error).__name__}: {error}")]


@pytest.mark.parametrize("key", ["", " \n"], ids=["empty", "blank"])
def test_suggest_without_a_tomtom_key_is_unavailable(client, settings, api_log, key):
    settings.TOMTOM_API_KEY = key

    response = client.get("/api/places/suggest", {"q": "Chicag"})

    assert response.status_code == 503
    assert response.json() == {"error": "Routing and search aren't configured on this server."}
    assert api_log() == [("api.views", logging.ERROR, "NotConfigured: TOMTOM_API_KEY is not set")]


def test_suggest_sends_a_pasted_key_without_surrounding_whitespace(client, settings, tomtom_http):
    settings.TOMTOM_API_KEY = " pasted-key\n"
    tomtom_http.reply(json_body={"results": []})

    assert client.get("/api/places/suggest", {"q": "Chicag"}).status_code == 200
    assert tomtom_http.requests[0].url.params["key"] == "pasted-key"


def test_a_tomtom_error_is_logged_with_its_reason_but_never_the_key(
    client, settings, tomtom_http, api_log, caplog
):
    # INFO is where httpx logs each request URL, key included; settings must keep it quiet.
    caplog.set_level(logging.INFO)
    settings.TOMTOM_API_KEY = "secret-key-123"
    echo = "Key secret-key-123 may not call https://api.tomtom.com/x.json?key=secret-key-123"
    tomtom_http.reply(403, {"detailedError": {"code": "Forbidden", "message": echo}})

    response = client.get("/api/places/suggest", {"q": "Chicag"})

    assert response.status_code == 502
    assert response.json() == {"error": "TomTom is unavailable; try again later."}
    assert api_log() == [
        (
            "api.views",
            logging.ERROR,
            "ProviderError: TomTom answered HTTP 403: Key <key> may not call <url>",
        )
    ]
    assert "secret-key-123" not in caplog.text


def test_suggest_rejects_post(client):
    assert client.post("/api/places/suggest").status_code == 405
