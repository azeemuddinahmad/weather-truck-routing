// The risk colour scale: one colour and label per level, used by the map, strips and legends.
import type { RiskLevel } from './rules'

// RiskStyle is how a level looks wherever it is shown.
export interface RiskStyle {
  label: string // the API's label, e.g. "No Travel"
  color: string
}

// Hue runs green to red, then a dark plum for No Travel so it never reads as just "more red".
export const RISK_SCALE: Readonly<Record<RiskLevel, RiskStyle>> = {
  low: { label: 'Low', color: '#2f9e62' },
  moderate: { label: 'Moderate', color: '#e9c53a' },
  high: { label: 'High', color: '#f08c2e' },
  severe: { label: 'Severe', color: '#d3362d' },
  no_travel: { label: 'No Travel', color: '#5e1a4f' },
  unknown: { label: 'Unknown', color: '#a0a8b2' },
}

// riskLabel is a level's display name.
export function riskLabel(level: RiskLevel): string {
  return RISK_SCALE[level].label
}

// riskColor is a level's colour.
export function riskColor(level: RiskLevel): string {
  return RISK_SCALE[level].color
}
