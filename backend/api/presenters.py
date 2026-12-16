"""JSON shapes of API responses: imperial units, UTC times ending in Z, [lon, lat] geometry."""

from dataclasses import asdict
from datetime import UTC, datetime
from typing import Any

from domain.corridor import CorridorGrid
from domain.geo import simplify
from domain.risk import RISK_RULES, RISK_SCORES, RiskLevel
from domain.route import Route
from trips.planner import PlannedCheckpoint, PlannedRoute, TripPlan

MILE_DIGITS = 2
COORD_DIGITS = 5  # about a metre
GRID_COORD_DIGITS = 4  # about 11 m, plenty for points miles apart
# About 30 m: invisible at route zoom, and a long-haul route drops from ~15k points to ~1k.
GEOMETRY_TOLERANCE_MI = 0.02


def risk_rules_json() -> dict[str, Any]:
    """risk_rules_json is the risk table with every level's label and score (None for Unknown)."""
    levels = [
        {"level": level.value, "label": level.label, "score": RISK_SCORES.get(level)}
        for level in RiskLevel
    ]
    return {"levels": levels, **asdict(RISK_RULES)}


def plan_json(plan: TripPlan, request: dict[str, Any]) -> dict[str, Any]:
    """plan_json is a trip plan with the validated request it answers."""
    ranking = plan.ranking
    return {
        "request": {**request, "departure": _time(request["departure"])},
        "routes": [_route(index, planned) for index, planned in enumerate(plan.routes)],
        "recommendation": {
            "route_index": ranking.recommended,
            "order": list(ranking.order),
            "reason": ranking.reason,
            "incomplete_weather": ranking.incomplete_weather,
        },
        "notices": list(plan.notices),
        "corridor_grid": _corridor_grid(plan.corridor_grid),
    }


def _route(index: int, planned: PlannedRoute) -> dict[str, Any]:
    route, schedule, score = planned.route, planned.schedule, planned.score
    return {
        "index": index,
        "distance_mi": _miles(route.distance_mi),
        "driving_s": round(route.driving_s),
        "trip_s": round(schedule.trip_s),
        "departure": _time(schedule.departure),
        "arrival": _time(schedule.arrival),
        "geometry": _geometry(route),
        "checkpoints": [_checkpoint(item) for item in planned.checkpoints],
        "rest_stops": [
            {
                "kind": placed.stop.kind.value,
                "start": _time(placed.stop.start),
                "end": _time(placed.stop.end),
                "mile": _miles(placed.stop.mile),
                "lat": _coord(placed.lat),
                "lon": _coord(placed.lon),
            }
            for placed in planned.rest_stops
        ],
        "segments": [
            {
                "start_mile": _miles(segment.start_mile),
                "end_mile": _miles(segment.end_mile),
                "level": segment.level.value,
            }
            for segment in planned.segments
        ],
        "score": {
            "miles_by_level": {
                level.value: _miles(miles) for level, miles in score.miles_by_level.items()
            },
            "unknown_miles": _miles(score.unknown_miles),
            "average_risk": None if score.average_risk is None else round(score.average_risk, 2),
        },
    }


def _geometry(route: Route) -> list[list[float]]:
    points = route.points
    kept = simplify([point.latlon for point in points], GEOMETRY_TOLERANCE_MI)
    return [[_coord(points[i].lon), _coord(points[i].lat)] for i in kept]


def _checkpoint(item: PlannedCheckpoint) -> dict[str, Any]:
    checkpoint, reading, risk = item.checkpoint, item.reading, item.risk
    return {
        "mile": _miles(checkpoint.mile),
        "lat": _coord(checkpoint.lat),
        "lon": _coord(checkpoint.lon),
        "eta": _time(checkpoint.eta),
        "weather": None if reading is None else asdict(reading),
        "level": risk.level.value,
        "reason": risk.reason,
        "load_rule_applied": risk.load_rule_applied,
    }


def _corridor_grid(grid: CorridorGrid) -> dict[str, Any]:
    return {
        "spacing_mi": _miles(grid.spacing_mi),
        "points": [
            [round(point.lon, GRID_COORD_DIGITS), round(point.lat, GRID_COORD_DIGITS)]
            for point in grid.points
        ],
    }


def _time(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def _miles(miles: float) -> float:
    return round(miles, MILE_DIGITS)


def _coord(degrees: float) -> float:
    return round(degrees, COORD_DIGITS)
