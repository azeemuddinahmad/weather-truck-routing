"""Route search: TomTom's routes plus detour candidates, until there are 3 distinct ones."""

from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from functools import partial
from typing import Protocol

from domain.alternatives import detour_waypoints, is_near_duplicate
from domain.geo import LatLon
from domain.route import Route
from providers.errors import NoRouteFound, ProviderError

WANTED_ROUTES = 3
# Each round offsets the midpoint by this share of the trip's straight-line span, both sides.
DETOUR_SHARES = (0.15, 0.3)


class RoutingProvider(Protocol):
    """RoutingProvider plans truck routes through stops, best first."""

    def truck_routes(
        self, stops: Sequence[LatLon], load_lb: float, departure: datetime, alternatives: int
    ) -> list[Route]:
        """truck_routes routes a truck carrying `load_lb` through `stops`, best route first."""
        ...


@dataclass(frozen=True, slots=True)
class RouteSearch:
    """RouteSearch holds up to 3 distinct routes, best first, and notices for the user."""

    routes: tuple[Route, ...]
    notices: tuple[str, ...]


def find_routes(
    routing: RoutingProvider,
    origin: LatLon,
    destination: LatLon,
    load_lb: float,
    departure: datetime,
) -> RouteSearch:
    """find_routes asks for 3 routes and, while fewer are distinct, adds detours via waypoints.

    Near-duplicates (TomTom's own included) are dropped, and failed detours skipped.
    """
    detour_failed = False
    routes: list[Route] = []
    direct = routing.truck_routes([origin, destination], load_lb, departure, WANTED_ROUTES - 1)
    _add_distinct(routes, direct)
    if not routes:
        raise NoRouteFound("TomTom returned no routes")

    for share in DETOUR_SHARES:
        if len(routes) >= WANTED_ROUTES:
            break
        detours = [
            [origin, waypoint, destination] for waypoint in detour_waypoints(routes[0], share)
        ]
        with ThreadPoolExecutor(max_workers=len(detours)) as pool:
            for candidates in pool.map(partial(_detour, routing, load_lb, departure), detours):
                detour_failed |= candidates is None
                _add_distinct(routes, candidates or [])

    if len(routes) >= WANTED_ROUTES:
        return RouteSearch(tuple(routes), ())
    return RouteSearch(tuple(routes), (_fewer_routes_notice(len(routes), detour_failed),))


def _detour(
    routing: RoutingProvider, load_lb: float, departure: datetime, stops: list[LatLon]
) -> list[Route] | None:
    """_detour routes through a waypoint: [] if none is drivable, None if TomTom failed."""
    try:
        return routing.truck_routes(stops, load_lb, departure, 0)
    except NoRouteFound:
        return []
    except ProviderError:
        return None


def _add_distinct(routes: list[Route], candidates: Sequence[Route]) -> None:
    for candidate in candidates:
        if len(routes) < WANTED_ROUTES and not any(
            is_near_duplicate(candidate, kept) for kept in routes
        ):
            routes.append(candidate)


def _fewer_routes_notice(count: int, detour_failed: bool) -> str:
    found = f"Only {count} distinct truck {'route' if count == 1 else 'routes'} found"
    if detour_failed:
        return f"{found}: TomTom couldn't route every alternative just now."
    return f"{found} between these places."
