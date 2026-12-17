"""HTTP endpoints of the trip-planning API."""

import logging
from dataclasses import asdict

from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response

from api import providers
from api.presenters import plan_json, risk_rules_json
from api.providers import NotConfigured
from api.serializers import SuggestQuerySerializer, TripPlanSerializer
from providers.errors import NoRouteFound, ProviderError, ProviderRefused
from trips.planner import plan_trip

logger = logging.getLogger(__name__)

# Checked in order, so subclasses come before ProviderError.
_TROUBLE = (
    (NotConfigured, 503, logging.ERROR, "Routing and search aren't configured on this server."),
    (NoRouteFound, 422, logging.WARNING, "No truck route was found between these places."),
    (
        ProviderRefused,
        503,
        logging.WARNING,
        "TomTom is busy or its free quota is used up; try again later.",
    ),
    (ProviderError, 502, logging.ERROR, "TomTom is unavailable; try again later."),
)


@api_view(["GET"])
def health(request: Request) -> Response:
    """health reports that the API is up; the frontend calls it on load to warm Django."""
    return Response({"status": "ok"})


@api_view(["GET"])
def risk_rules(request: Request) -> Response:
    """risk_rules serves the risk table, so the browser classifies the heatmap the same way."""
    return Response(risk_rules_json())


@api_view(["GET"])
def places_suggest(request: Request) -> Response:
    """places_suggest returns US places matching the text typed so far (`q`)."""
    query = SuggestQuerySerializer(data=request.query_params)
    query.is_valid(raise_exception=True)
    try:
        places = providers.tomtom_client().suggest(query.validated_data["q"])
    except (NotConfigured, ProviderError) as error:
        return _trouble(error)
    return Response({"results": [asdict(place) for place in places]})


@api_view(["POST"])
def trips_plan(request: Request) -> Response:
    """trips_plan returns up to 3 checked and ranked routes for a trip."""
    trip = TripPlanSerializer(data=request.data)
    trip.is_valid(raise_exception=True)
    try:
        plan = plan_trip(trip.trip_request(), providers.tomtom_client(), providers.weather_client())
    except (NotConfigured, ProviderError) as error:
        return _trouble(error)
    return Response(plan_json(plan, trip.validated_data))


def _trouble(error: Exception) -> Response:
    for kind, status, level, message in _TROUBLE:
        if isinstance(error, kind):
            # The response hides the cause, so the server log is the only place to find it.
            logger.log(level, "%s: %s", type(error).__name__, error)
            return Response({"error": message}, status=status)
    raise error
