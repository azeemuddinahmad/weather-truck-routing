"""Provider clients built from settings; tests swap these factories for fakes."""

from functools import lru_cache

import httpx
from django.conf import settings
from django.core.cache import cache

from providers.open_meteo import OpenMeteoClient
from providers.tomtom import TomTomClient


class NotConfigured(Exception):
    """NotConfigured means the server has no TomTom API key."""


@lru_cache(maxsize=1)
def _http() -> httpx.Client:
    # One pooled client per server instance; each request sets its own timeout.
    return httpx.Client(headers={"User-Agent": "weather-truck-routing"})


def tomtom_client() -> TomTomClient:
    """tomtom_client returns a TomTom client, or raises NotConfigured without a key."""
    # A key pasted into a dashboard can bring a trailing newline, which TomTom refuses.
    key = settings.TOMTOM_API_KEY.strip()
    if not key:
        raise NotConfigured("TOMTOM_API_KEY is not set")
    return TomTomClient(key, _http())


def weather_client() -> OpenMeteoClient:
    """weather_client returns an Open-Meteo client backed by the per-instance cache."""
    return OpenMeteoClient(_http(), cache)
