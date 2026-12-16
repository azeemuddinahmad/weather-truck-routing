// Plan data as GeoJSON for the map: built once per plan, then styled by the layers.
import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import type { Checkpoint, PlannedRoute } from '../api/types'
import type { RiskLevel } from '../risk/rules'

// RouteProps tags a route line with its index in the plan.
export interface RouteProps {
  route: number
}

// CheckpointProps tags a checkpoint with its route, its place in that route and its level.
export interface CheckpointProps {
  route: number
  checkpoint: number
  level: RiskLevel
}

// Bounds is [[west, south], [east, north]].
export type Bounds = [[number, number], [number, number]]

// routeLines draws each route as a line.
export function routeLines(
  routes: readonly PlannedRoute[],
): FeatureCollection<LineString, RouteProps> {
  return collection(
    routes.map((route) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: route.geometry },
      properties: { route: route.index },
    })),
  )
}

// checkpointPoints puts every route's checkpoints in one collection, for one circle layer.
export function checkpointPoints(
  routes: readonly PlannedRoute[],
): FeatureCollection<Point, CheckpointProps> {
  return collection(
    routes.flatMap((route) =>
      route.checkpoints.map((checkpoint, i) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point',
          coordinates: [checkpoint.lon, checkpoint.lat],
        },
        properties: {
          route: route.index,
          checkpoint: i,
          level: checkpoint.level,
        },
      })),
    ),
  )
}

// findCheckpoint returns the checkpoint a clicked feature's properties name, if any.
export function findCheckpoint(
  routes: readonly PlannedRoute[],
  properties: Record<string, unknown> | null | undefined,
): Checkpoint | undefined {
  const { route, checkpoint } = properties ?? {}
  if (typeof route !== 'number' || typeof checkpoint !== 'number')
    return undefined
  return routes.find((planned) => planned.index === route)?.checkpoints[
    checkpoint
  ]
}

// routesBounds spans every route's line and rest stops.
export function routesBounds(routes: readonly PlannedRoute[]): Bounds {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const route of routes) {
    const stops = route.rest_stops.map(({ lon, lat }) => [lon, lat])
    for (const [lon, lat] of [...route.geometry, ...stops]) {
      west = Math.min(west, lon)
      east = Math.max(east, lon)
      south = Math.min(south, lat)
      north = Math.max(north, lat)
    }
  }
  return [
    [west, south],
    [east, north],
  ]
}

function collection<G extends LineString | Point, P>(
  features: Feature<G, P>[],
): FeatureCollection<G, P> {
  return { type: 'FeatureCollection', features }
}
