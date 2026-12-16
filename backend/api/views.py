"""HTTP endpoints of the trip-planning API."""

from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response


@api_view(["GET"])
def health(request: Request) -> Response:
    """health reports that the API is up; the frontend calls it on load to warm Django."""
    return Response({"status": "ok"})
