"""Request validation for the API: each invalid field comes back in a 400 response."""

from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

from domain.geo import LatLon, distance_mi
from trips.planner import TripRequest

MAX_LOAD_LB = 80_000  # the US federal gross weight limit, so no load can be heavier
INTERVALS_MI = (10, 25, 50)
# A departure set to "now" may be a few minutes old by the time the form is sent.
DEPARTURE_GRACE = timedelta(minutes=15)
DEPARTURE_HORIZON = timedelta(days=7)
MIN_TRIP_MI = 0.1


class SuggestQuerySerializer(serializers.Serializer):
    """SuggestQuerySerializer validates the text typed so far."""

    q = serializers.CharField(min_length=2, max_length=100)


class PlaceSerializer(serializers.Serializer):
    """PlaceSerializer validates a position, with the label the user picked."""

    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    label = serializers.CharField(max_length=200, required=False, default="", allow_blank=True)


class TripPlanSerializer(serializers.Serializer):
    """TripPlanSerializer validates a trip: places, departure, load and checkpoint interval."""

    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure = serializers.DateTimeField()  # a time without an offset is read as UTC
    load_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)
    interval_mi = serializers.ChoiceField(choices=INTERVALS_MI)

    def validate_departure(self, departure):
        """validate_departure keeps departure between now (less a grace) and 7 days ahead."""
        now = timezone.now()
        if departure < now - DEPARTURE_GRACE:
            raise serializers.ValidationError("Departure can't be in the past.")
        if departure > now + DEPARTURE_HORIZON:
            raise serializers.ValidationError("Departure must be within 7 days.")
        return departure

    def validate(self, attrs):
        """validate rejects a destination at the origin."""
        if distance_mi(_latlon(attrs["origin"]), _latlon(attrs["destination"])) < MIN_TRIP_MI:
            raise serializers.ValidationError(
                {"destination": "Destination must differ from the origin."}
            )
        return attrs

    def trip_request(self) -> TripRequest:
        """trip_request is the validated trip as the planner takes it."""
        data = self.validated_data
        return TripRequest(
            origin=_latlon(data["origin"]),
            destination=_latlon(data["destination"]),
            departure=data["departure"],
            load_lb=data["load_lb"],
            interval_mi=data["interval_mi"],
        )


def _latlon(place: dict) -> LatLon:
    return LatLon(place["lat"], place["lon"])
