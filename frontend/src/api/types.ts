// Shapes of the trip-planning API: imperial units, UTC ISO times, [lon, lat] geometry.
import type { CorridorGrid } from '../heatmap/corridorHeatmap'
import type { RiskLevel } from '../risk/rules'

// Interval is the spacing between checkpoints, in miles.
export type Interval = 10 | 25 | 50

// Place is a picked suggestion: what the user saw and where it is.
export interface Place {
  label: string
  lat: number
  lon: number
}

// TripRequest is the body of POST /api/trips/plan.
export interface TripRequest {
  origin: Place
  destination: Place
  departure: string // ISO time
  load_lb: number
  interval_mi: Interval
}

// Weather is a checkpoint's forecast at its ETA; null marks a missing value.
export interface Weather {
  wind_mph: number | null
  gust_mph: number | null // shown, never classified
  rain_in_hr: number | null
  snow_in_hr: number | null
}

// Checkpoint is a sampled point on a route with its ETA, weather and risk.
export interface Checkpoint {
  mile: number
  lat: number
  lon: number
  eta: string
  weather: Weather | null // null when the forecast is unavailable
  level: RiskLevel
  reason: string
  load_rule_applied: boolean
}

// RestStop is a break or an off-duty rest the driving schedule placed on a route.
export interface RestStop {
  kind: 'break' | 'off_duty'
  start: string
  end: string
  mile: number
  lat: number
  lon: number
}

// Segment is the stretch between two checkpoints, at the worse level of its ends.
export interface Segment {
  start_mile: number
  end_mile: number
  level: RiskLevel
}

// RouteScore sums a route's miles per level; Unknown miles stay out of the average.
export interface RouteScore {
  miles_by_level: Partial<Record<RiskLevel, number>>
  unknown_miles: number
  average_risk: number | null // 0 (Low) to 4 (No Travel); null if every mile is Unknown
}

// PlannedRoute is one route option, checked and scored.
export interface PlannedRoute {
  index: number
  distance_mi: number
  driving_s: number
  trip_s: number // driving plus rest stops
  departure: string
  arrival: string
  geometry: [lon: number, lat: number][]
  checkpoints: Checkpoint[]
  rest_stops: RestStop[]
  segments: Segment[]
  score: RouteScore
}

// Recommendation is the ranking: route indexes safest first and why the first won.
export interface Recommendation {
  route_index: number
  order: number[]
  reason: string
  incomplete_weather: boolean // every route, the recommended one too, has Unknown miles
}

// TripPlan is the response of POST /api/trips/plan.
export interface TripPlan {
  request: TripRequest
  routes: PlannedRoute[]
  recommendation: Recommendation
  notices: string[]
  corridor_grid: CorridorGrid
}
