"""smoke_trip plans a live Chicago, IL → Denver, CO trip through the API and checks the answer."""

import json
import time
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.test import Client
from django.utils import timezone

from domain.corridor import MAX_POINTS
from domain.schedule import HOUR
from trips.routes import WANTED_ROUTES

ORIGIN = {"lat": 41.8781, "lon": -87.6298, "label": "Chicago, IL"}
DESTINATION = {"lat": 39.7392, "lon": -104.9903, "label": "Denver, CO"}
LOAD_LB = 42_000
INTERVAL_MI = 25


class Command(BaseCommand):
    """Command runs the smoke trip; it calls TomTom and Open-Meteo for real."""

    help = "Plan a live Chicago, IL → Denver, CO trip and check routes, checkpoints and rests."

    def handle(self, *args: Any, **options: Any) -> None:
        """handle checks a suggestion, plans the trip, prints a report and fails on any gap."""
        if not settings.TOMTOM_API_KEY:
            raise CommandError("TOMTOM_API_KEY is not set; add it to the repo-root .env")
        client = Client(SERVER_NAME="localhost")

        suggestions = _call(client.get, "/api/places/suggest", {"q": "Chicago"})["results"]
        if not suggestions:
            raise CommandError("no suggestions for 'Chicago'")
        self.stdout.write(f"Suggestion: {suggestions[0]['label']}")

        departure = (timezone.now() + timedelta(hours=1)).replace(minute=0, second=0, microsecond=0)
        trip = {
            "origin": ORIGIN,
            "destination": DESTINATION,
            "departure": departure.isoformat(),
            "load_lb": LOAD_LB,
            "interval_mi": INTERVAL_MI,
        }
        started = time.monotonic()
        plan = _call(client.post, "/api/trips/plan", trip, content_type="application/json")
        self._report(plan, time.monotonic() - started)

        found = problems(plan)
        if found:
            raise CommandError("; ".join(found))
        self.stdout.write(self.style.SUCCESS("Smoke trip passed"))

    def _report(self, plan: dict[str, Any], seconds: float) -> None:
        self.stdout.write(f"Planned {ORIGIN['label']} → {DESTINATION['label']} in {seconds:.1f} s")
        for route in plan["routes"]:
            levels = {
                level: miles for level, miles in route["score"]["miles_by_level"].items() if miles
            }
            self.stdout.write(
                f"Route {route['index'] + 1}: {route['distance_mi']} mi, "
                f"driving {route['driving_s'] / HOUR:.1f} h, trip {route['trip_s'] / HOUR:.1f} h, "
                f"{len(route['checkpoints'])} checkpoints, {len(route['rest_stops'])} rest stops, "
                f"{len(route['geometry'])} points, miles by level {levels}, "
                f"unknown {route['score']['unknown_miles']} mi"
            )
        recommendation = plan["recommendation"]
        self.stdout.write(
            f"Recommended: route {recommendation['route_index'] + 1} ({recommendation['reason']})"
        )
        grid = plan["corridor_grid"]
        self.stdout.write(
            f"Corridor grid: {len(grid['points'])} points every {grid['spacing_mi']:.1f} mi"
        )
        for notice in plan["notices"]:
            self.stdout.write(f"Notice: {notice}")
        size_kb = len(json.dumps(plan, separators=(",", ":"))) / 1024
        self.stdout.write(f"Response size: {size_kb:.0f} KB")


def problems(plan: dict[str, Any]) -> list[str]:
    """problems lists how a plan falls short of 3 checked routes, a pick and a corridor grid."""
    routes = plan["routes"]
    wanted = WANTED_ROUTES
    found = [] if len(routes) == wanted else [f"expected {wanted} routes, got {len(routes)}"]
    for number, route in enumerate(routes, start=1):
        if len(route["checkpoints"]) < 2:
            found.append(f"route {number} has fewer than 2 checkpoints")
        if not route["rest_stops"]:
            found.append(f"route {number} has no rest stops")
    if not 0 <= plan["recommendation"]["route_index"] < len(routes):
        found.append("recommendation points at no route")
    points = len(plan["corridor_grid"]["points"])
    if not 0 < points <= MAX_POINTS:
        found.append(f"corridor grid has {points} points, expected 1 to {MAX_POINTS}")
    return found


def _call(method: Any, path: str, data: dict[str, Any], **extra: Any) -> dict[str, Any]:
    response = method(path, data, **extra)
    if response.status_code != 200:
        raise CommandError(f"{path} answered HTTP {response.status_code}: {response.json()}")
    return response.json()
