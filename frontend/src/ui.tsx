import type { RiskLevel } from './risk/rules'
import { riskColor } from './risk/scale'

// Stat is one term and its value inside a <dl>.
export function Stat({
  term,
  value,
  className = 'stat',
}: {
  term: string
  value: string
  className?: string
}) {
  return (
    <div className={className}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  )
}

// RiskSwatch is a level's colour chip, as used in every key to the risk scale.
export function RiskSwatch({
  level,
  round = false,
}: {
  level: RiskLevel
  round?: boolean
}) {
  return (
    <span
      className={round ? 'swatch swatch--round' : 'swatch'}
      style={{ backgroundColor: riskColor(level) }}
    />
  )
}
