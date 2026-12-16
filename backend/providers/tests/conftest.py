import json
from pathlib import Path

import httpx
import pytest

from domain.geo import LatLon

FIXTURES = Path(__file__).resolve().parent / "fixtures"
# The recorded fixtures' places.
DENVER, COLORADO_SPRINGS = LatLon(39.7392, -104.9903), LatLon(38.8339, -104.8214)


def load_fixture(name):
    """load_fixture reads a recorded provider response."""
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


class Recorder:
    """Recorder answers every request with queued responses and keeps the requests it saw."""

    def __init__(self):
        self.requests: list[httpx.Request] = []
        self.responses: list[httpx.Response | Exception] = []

    def reply(self, status=200, json_body=None):
        self.responses.append(httpx.Response(status, json=json_body))

    def fail(self, error):
        self.responses.append(error)

    def handle(self, request):
        self.requests.append(request)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    def client(self):
        return httpx.Client(transport=httpx.MockTransport(self.handle))


@pytest.fixture
def recorder():
    return Recorder()
