import httpx
import pytest


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """no_network fails any test that reaches a real HTTP transport; tests use fixtures or fakes."""

    def refuse(_transport, request):
        raise RuntimeError(f"tests must not call external services ({request.url.host})")

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", refuse)
