// Risk rules as served by GET /api/risk-rules: the backend's single source of thresholds.

// RISK_LEVELS lists Low to No Travel, then Unknown; a level's index is its compact code.
export const RISK_LEVELS = [
  'low',
  'moderate',
  'high',
  'severe',
  'no_travel',
  'unknown',
] as const

// RiskLevel is a checkpoint or grid point's weather risk, from Low to No Travel, or Unknown.
export type RiskLevel = (typeof RISK_LEVELS)[number]

// Forecast is the weather the rules classify; null marks a reading the provider lacks.
export interface Forecast {
  wind_mph: number | null // sustained; gusts are never classified
  rain_in_hr: number | null
  snow_in_hr: number | null
}

// LevelInfo is a level's display label and score (null for Unknown).
export interface LevelInfo {
  level: RiskLevel
  label: string
  score: number | null
}

// Band says a condition reaches `level` at `threshold` (strictly above it if not inclusive).
export interface Band {
  level: RiskLevel
  threshold: number
  inclusive: boolean
}

// ConditionRule holds one condition's bands, mildest first; below them all it is Low.
export interface ConditionRule {
  forecast_field: keyof Forecast
  label: string
  unit: string
  bands: Band[]
}

// LoadRule raises the wind level to `level` for loads over `over_lb` in a wind range.
export interface LoadRule {
  wind_min_mph: number // inclusive
  wind_below_mph: number // exclusive
  over_lb: number // the load must be strictly heavier
  level: RiskLevel
}

// RiskRules is the whole table; conditions come in tie-break order (wind, rain, snow).
export interface RiskRules {
  levels: LevelInfo[]
  conditions: ConditionRule[]
  load_rules: LoadRule[]
}

// fetchRiskRules loads the table from the API, rejecting on an error status.
export async function fetchRiskRules(signal?: AbortSignal): Promise<RiskRules> {
  const response = await fetch('/api/risk-rules', { signal })
  if (!response.ok)
    throw new Error(`Risk rules request failed (${response.status})`)
  return response.json()
}
