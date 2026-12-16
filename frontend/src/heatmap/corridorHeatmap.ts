// Corridor heatmap data: a risk level for every grid point and every hour 0–48 from departure.
import { createRiskClassifier } from '../risk/classifier'
import { RISK_LEVELS, type RiskRules } from '../risk/rules'
import type { LonLat } from '../geo'
import {
  coveringHour,
  fetchHourlyForecasts,
  type WeatherFailure,
} from './openMeteo'

export const HEATMAP_HOURS = 49 // frames 0–48; frame k is departure + k h
// HEATMAP_UNAVAILABLE is what the UI shows for an unavailable heatmap; routes still work.
export const HEATMAP_UNAVAILABLE = 'Heatmap temporarily unavailable'

// CorridorGrid is the plan response's evenly spaced lattice around the routes.
export interface CorridorGrid {
  spacing_mi: number
  points: LonLat[] // rounded to 4 decimals
}

// HeatmapPoint is a grid point with its level code (an index into RISK_LEVELS) for each frame.
export interface HeatmapPoint {
  lon: number
  lat: number
  levels: Uint8Array // HEATMAP_HOURS codes
}

// CorridorHeatmap is the ready heatmap, or why it is temporarily unavailable.
export type CorridorHeatmap =
  | {
      status: 'ready'
      firstHour: number // epoch ms of Open-Meteo's hour label behind frame 0
      points: HeatmapPoint[]
    }
  | { status: 'unavailable'; reason: WeatherFailure }

// HeatmapRequest is what a planned trip gives the heatmap.
export interface HeatmapRequest {
  grid: CorridorGrid
  departure: Date
  loadLb: number
  rules: RiskRules
  signal?: AbortSignal // cancelling rejects with its AbortError
}

// loadCorridorHeatmap classifies every grid point and frame with the checkpoints' rules and load.
// Frame k uses the Open-Meteo hour ending at or after departure + k h, as checkpoint ETAs do.
export async function loadCorridorHeatmap({
  grid,
  departure,
  loadLb,
  rules,
  signal,
}: HeatmapRequest): Promise<CorridorHeatmap> {
  const firstHour = coveringHour(departure.getTime())
  const weather = await fetchHourlyForecasts(
    grid.points,
    { firstHour, hours: HEATMAP_HOURS },
    signal,
  )
  if (!weather.ok) {
    return { status: 'unavailable', reason: weather.reason }
  }

  const classifier = createRiskClassifier(rules)
  const points = grid.points.map(([lon, lat], i) => {
    const levels = new Uint8Array(HEATMAP_HOURS)
    weather.forecasts[i].forEach((forecast, frame) => {
      levels[frame] = RISK_LEVELS.indexOf(classifier.level(forecast, loadLb))
    })
    return { lon, lat, levels }
  })
  return { status: 'ready', firstHour, points }
}
