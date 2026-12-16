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
    ("error", "status"),
    [(ProviderRefused("busy"), 503), (ProviderError("down"), 502)],
)
def test_suggest_reports_provider_trouble(client, monkeypatch, error, status):
    monkeypatch.setattr(providers, "tomtom_client", lambda: FakeTomTom(places=error))

    response = client.get("/api/places/suggest", {"q": "Chicag"})

    assert response.status_code == status
    assert "error" in response.json()


def test_suggest_without_a_tomtom_key_is_unavailable(client, settings):
    settings.TOMTOM_API_KEY = ""

    response = client.get("/api/places/suggest", {"q": "Chicag"})

    assert response.status_code == 503
    assert response.json() == {"error": "Routing and search aren't configured on this server."}


def test_suggest_rejects_post(client):
    assert client.post("/api/places/suggest").status_code == 405
