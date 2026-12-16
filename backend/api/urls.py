"""URL routes for the HTTP API."""

from django.urls import path

from api import views

urlpatterns = [
    path("health", views.health, name="health"),
    path("places/suggest", views.places_suggest, name="places-suggest"),
    path("trips/plan", views.trips_plan, name="trips-plan"),
    path("risk-rules", views.risk_rules, name="risk-rules"),
]
