import pytest
from django.core.cache import cache

from api import providers
from trips.tests.fakes import DISTINCT, FakeTomTom, FakeWeather, calm


@pytest.fixture(autouse=True)
def clear_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def routing(monkeypatch):
    """routing swaps TomTom for a fake with 3 distinct recorded routes; tests may change it."""
    fake = FakeTomTom(DISTINCT)
    monkeypatch.setattr(providers, "tomtom_client", lambda: fake)
    return fake


@pytest.fixture
def weather(monkeypatch):
    """weather swaps Open-Meteo for calm weather everywhere."""
    fake = FakeWeather(calm)
    monkeypatch.setattr(providers, "weather_client", lambda: fake)
    return fake
