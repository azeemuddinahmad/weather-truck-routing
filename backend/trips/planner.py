"""Trip planning: routes, schedules, checkpoint weather and risk, scores, ranking and corridor."""

from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from domain.checkpoints import Checkpoint, sample_checkpoints
from domain.corridor import CorridorGrid, corridor_grid
from domain.geo import LatLon
from domain.ranking import Ranking, rank_routes
from domain.risk import CheckpointRisk, classify_checkpoint
from domain.route import Route
from domain.schedule import DrivingSchedule, RestStop, plan_schedule
from domain.scoring import CheckpointLevel, RouteScore, Segment, score_route, segments
from providers.open_meteo import Reading, WeatherLookup
from trips.routes import RoutingProvider, find_routes


class WeatherProvider(Protocol):
    """WeatherProvider forecasts each (position, ETA), with notices for what it couldn't."""

    def readings(self, points: Sequence[tuple[LatLon, datetime]]) -> WeatherLookup:
        """readings forecasts each (position, ETA), with None where it couldn't."""
        ...


@dataclass(frozen=True, slots=True)
class TripRequest:
    """TripRequest is what the driver asks for."""

    origin: LatLon
    destination: LatLon
    departure: datetime
    load_lb: float
    interval_mi: float  # checkpoint spacing: 10, 25 or 50


@dataclass(frozen=True, slots=True)
class PlannedCheckpoint:
    """PlannedCheckpoint is a checkpoint with its weather (None if unknown) and risk."""

    checkpoint: Checkpoint
    reading: Reading | None
    risk: CheckpointRisk


@dataclass(frozen=True, slots=True)
class PlacedRestStop:
    """PlacedRestStop is a rest stop with its position on the route."""

    stop: RestStop
    lat: float
    lon: float


@dataclass(frozen=True, slots=True)
class PlannedRoute:
    """PlannedRoute is one route option, checked and scored."""

    route: Route
    schedule: DrivingSchedule
    checkpoints: tuple[PlannedCheckpoint, ...]
    rest_stops: tuple[PlacedRestStop, ...]
    segments: tuple[Segment, ...]
    score: RouteScore


@dataclass(frozen=True, slots=True)
class TripPlan:
    """TripPlan holds the route options in TomTom's order, their ranking and user notices."""

    routes: tuple[PlannedRoute, ...]
    ranking: Ranking
    notices: tuple[str, ...]
    corridor_grid: CorridorGrid  # where the browser's heatmap reads the weather


def plan_trip(request: TripRequest, routing: RoutingProvider, weather: WeatherProvider) -> TripPlan:
    """plan_trip finds up to 3 routes, checks their weather at the truck's ETAs and ranks them.

    All routes' checkpoints share one weather lookup; one corridor grid spans every route.
    """
    search = find_routes(
        routing, request.origin, request.destination, request.load_lb, request.departure
    )
    drafts = []
    for route in search.routes:
        schedule = plan_schedule(request.departure, route.profile())
        drafts.append((route, schedule, sample_checkpoints(route, schedule, request.interval_mi)))

    lookup = weather.readings(
        [
            (checkpoint.latlon, checkpoint.eta)
            for _, _, checkpoints in drafts
            for checkpoint in checkpoints
        ]
    )
    readings = iter(lookup.readings)
    routes = tuple(
        _plan_route(route, schedule, checkpoints, readings, request.load_lb)
        for route, schedule, checkpoints in drafts
    )
    ranking = rank_routes([planned.score for planned in routes])
    return TripPlan(
        routes=routes,
        ranking=ranking,
        notices=search.notices + lookup.notices,
        corridor_grid=corridor_grid(search.routes),
    )


def _plan_route(
    route: Route,
    schedule: DrivingSchedule,
    checkpoints: Sequence[Checkpoint],
    readings: Iterator[Reading | None],
    load_lb: float,
) -> PlannedRoute:
    planned = []
    for checkpoint in checkpoints:
        reading = next(readings)
        forecast = reading.forecast() if reading is not None else None
        risk = classify_checkpoint(forecast, load_lb)
        planned.append(PlannedCheckpoint(checkpoint, reading, risk))

    levels = [CheckpointLevel(item.checkpoint.mile, item.risk.level) for item in planned]
    rest_stops = []
    for stop in schedule.rest_stops:
        point = route.at_mile(stop.mile)
        rest_stops.append(PlacedRestStop(stop, point.lat, point.lon))
    return PlannedRoute(
        route=route,
        schedule=schedule,
        checkpoints=tuple(planned),
        rest_stops=tuple(rest_stops),
        segments=tuple(segments(levels)),
        score=score_route(levels, schedule.trip_s),
    )
