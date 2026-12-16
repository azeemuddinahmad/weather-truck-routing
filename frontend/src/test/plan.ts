// Hand-built trip plans for tests, shaped like POST /api/trips/plan responses.
import type {
  Checkpoint,
  PlannedRoute,
  RestStop,
  TripPlan,
  Weather,
} from '../api/types'
import type { RiskLevel } from '../risk/rules'

const DEPARTURE = '2026-12-17T15:00:00Z'
const MPH = 50 // steady speed, so mile m is reached m / 50 h after departure
const CALM: Weather = {
  wind_mph: 8.6,
  gust_mph: 13.2,
  rain_in_hr: 0,
  snow_in_hr: 0,
}

// RouteSpec describes a straight test route: one checkpoint level per `interval` miles.
export interface RouteSpec {
  levels: RiskLevel[] // checkpoint levels from mile 0; the last is the destination
  interval?: number
  start?: [lon: number, lat: number]
  restStops?: RestStop[]
  weather?: (i: number) => Weather | null
}

function at(hours: number): string {
  return new Date(Date.parse(DEPARTURE) + hours * 3_600_000)
    .toISOString()
    .replace('.000', '')
}

// worse is the riskier of two levels; Unknown loses to any known level but Low.
function worse(a: RiskLevel, b: RiskLevel): RiskLevel {
  const order: RiskLevel[] = ['low', 'moderate', 'high', 'severe', 'no_travel']
  if (a === 'unknown') return b === 'low' ? 'unknown' : b
  if (b === 'unknown') return a === 'low' ? 'unknown' : a
  return order.indexOf(a) >= order.indexOf(b) ? a : b
}

// routeOf builds a route heading east from `start`, about 69 miles per degree.
export function routeOf(index: number, spec: RouteSpec): PlannedRoute {
  const {
    levels,
    interval = 25,
    start = [-111.9, 40.76],
    restStops = [],
  } = spec
  const distance = (levels.length - 1) * interval
  const position = (mile: number): [number, number] => [
    Number((start[0] + mile / 69).toFixed(5)),
    start[1],
  ]
  const checkpoints: Checkpoint[] = levels.map((level, i) => {
    const mile = i * interval
    const [lon, lat] = position(mile)
    const weather =
      spec.weather?.(i) ?? (level === 'unknown' ? null : { ...CALM })
    return {
      mile,
      lat,
      lon,
      eta: at(mile / MPH),
      weather,
      level,
      reason:
        level === 'unknown'
          ? 'Forecast unavailable → Unknown'
          : `Test ${level}`,
      load_rule_applied: false,
    }
  })
  const segments = checkpoints.slice(1).map((end, i) => ({
    start_mile: checkpoints[i].mile,
    end_mile: end.mile,
    level: worse(checkpoints[i].level, end.level),
  }))
  const milesByLevel: Partial<Record<RiskLevel, number>> = {
    low: 0,
    moderate: 0,
    high: 0,
    severe: 0,
    no_travel: 0,
  }
  let unknown = 0
  for (const { start_mile, end_mile, level } of segments) {
    if (level === 'unknown') unknown += end_mile - start_mile
    else
      milesByLevel[level] = (milesByLevel[level] ?? 0) + end_mile - start_mile
  }
  const restSeconds = restStops.reduce(
    (total, stop) =>
      total + (Date.parse(stop.end) - Date.parse(stop.start)) / 1000,
    0,
  )
  const drivingSeconds = (distance / MPH) * 3600
  return {
    index,
    distance_mi: distance,
    driving_s: drivingSeconds,
    trip_s: drivingSeconds + restSeconds,
    departure: DEPARTURE,
    arrival: at((drivingSeconds + restSeconds) / 3600),
    geometry: [position(0), position(distance / 2), position(distance)],
    checkpoints,
    rest_stops: restStops,
    segments,
    score: {
      miles_by_level: milesByLevel,
      unknown_miles: unknown,
      average_risk: 0.5,
    },
  }
}

// restStopAt is a stop of `kind` at `mile`, starting `hours` after departure.
export function restStopAt(
  mile: number,
  hours: number,
  kind: RestStop['kind'] = 'break',
): RestStop {
  const length = kind === 'break' ? 0.5 : 10
  return {
    kind,
    start: at(hours),
    end: at(hours + length),
    mile,
    lat: 40.76,
    lon: Number((-111.9 + mile / 69).toFixed(5)),
  }
}

// planOf wraps routes in a plan recommending `recommended`, listed first in the order.
export function planOf(
  routes: PlannedRoute[],
  overrides: Partial<TripPlan['recommendation']> & {
    notices?: string[]
  } = {},
): TripPlan {
  const { notices = [], ...recommendation } = overrides
  const recommended = recommendation.route_index ?? 0
  return {
    request: {
      origin: { label: 'Salt Lake City, UT', lat: 40.7608, lon: -111.891 },
      destination: { label: 'Cheyenne, WY', lat: 41.14, lon: -104.8202 },
      departure: DEPARTURE,
      load_lb: 42_000,
      interval_mi: 25,
    },
    routes,
    recommendation: {
      route_index: recommended,
      order: [
        recommended,
        ...routes.map((r) => r.index).filter((i) => i !== recommended),
      ],
      reason: 'Fewest Severe miles: 0 mi vs 25 mi',
      incomplete_weather: false,
      ...recommendation,
    },
    notices,
    corridor_grid: { spacing_mi: 20, points: [[-111.9, 40.76]] },
  }
}

// threeRoutes is a typical plan: route 1 is recommended, route 0 has a Severe stretch.
export function threeRoutes(): TripPlan {
  return planOf(
    [
      routeOf(0, { levels: ['low', 'low', 'severe', 'moderate', 'low'] }),
      routeOf(1, {
        levels: ['low', 'low', 'low', 'low', 'low', 'low'],
        start: [-111.9, 40.9],
        restStops: [restStopAt(100, 2)],
      }),
      routeOf(2, {
        levels: ['low', 'moderate', 'moderate', 'low', 'low', 'low', 'low'],
        start: [-111.9, 40.6],
      }),
    ],
    { route_index: 1, order: [1, 2, 0] },
  )
}
