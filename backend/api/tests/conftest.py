import pytest
from django.core.cache import cache

from api import providers
from trips.tests.fakes import TOMTOM, VIA, FakeRouting, FakeWeather, calm


class FakeSearch:
    """FakeSearch stands in for TomTom's place suggestions."""

    def __init__(self, answer):
        self.answer = answer
        self.queries = []

    def suggest(self, query):
        self.queries.append(query)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def routing(monkeypatch):
    """routing swaps TomTom for a fake with 3 distinct recorded routes; tests may change it."""
    fake = FakeRouting([TOMTOM[0], TOMTOM[2], VIA])
    monkeypatch.setattr(providers, "tomtom_client", lambda: fake)
    return fake


@pytest.fixture
def weather(monkeypatch):
    """weather swaps Open-Meteo for calm weather everywhere."""
    fake = FakeWeather(calm)
    monkeypatch.setattr(providers, "weather_client", lambda: fake)
    return fake
