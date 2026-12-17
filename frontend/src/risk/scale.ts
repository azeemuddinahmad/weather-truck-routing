// The risk colour scale: one colour and label per level, used by the map, strips and legends.
import type { RiskLevel } from './rules'

// RiskStyle is how a level looks wherever it is shown.
export interface RiskStyle {
  label: string // the API's label, e.g. "No Travel"
  color: string
}

// Weather-radar order on the dark map: green to red, then violet for No Travel so it never reads
// as just "more red". Moderate and High differ in lightness too, for red-green colour blindness.
export const RISK_SCALE: Readonly<Record<RiskLevel, RiskStyle>> = {
  low: { label: 'Low', color: '#34c47c' },
  moderate: { label: 'Moderate', color: '#ffe26a' },
  high: { label: 'High', color: '#f2771f' },
  severe: { label: 'Severe', color: '#ee4152' },
  no_travel: { label: 'No Travel', color: '#c45cff' },
  unknown: { label: 'Unknown', color: '#8a96a6' },
}

// riskLabel is a level's display name.
export function riskLabel(level: RiskLevel): string {
  return RISK_SCALE[level].label
}

// riskColor is a level's colour.
export function riskColor(level: RiskLevel): string {
  return RISK_SCALE[level].color
}
