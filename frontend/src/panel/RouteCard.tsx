import type { PlannedRoute } from '../api/types'
import { formatClock, formatDuration, formatMiles } from '../format'
import { RISK_LEVELS } from '../risk/rules'
import { riskColor, riskLabel } from '../risk/scale'
import { RiskStrip } from './RiskStrip'

const SCORED_LEVELS = RISK_LEVELS.filter((level) => level !== 'unknown')

interface RouteCardProps {
  route: PlannedRoute
  rank: number // 1 is the safest
  reason: string | null // why it is recommended; null for the others
  selected: boolean
  onSelect: () => void
}

// RouteCard summarises one route: times, miles per risk level and its risk strip.
export function RouteCard({
  route,
  rank,
  reason,
  selected,
  onSelect,
}: RouteCardProps) {
  const name = `Route ${rank}`
  const recommended = reason !== null
  const {
    miles_by_level: milesByLevel,
    unknown_miles,
    average_risk,
  } = route.score

  return (
    // The header button is the keyboard control; the card takes mouse clicks anywhere.
    <li
      className={`route-card${selected ? ' route-card--selected' : ''}`}
      onClick={onSelect}
    >
      <button
        type="button"
        className="route-card__head"
        aria-pressed={selected}
        aria-label={recommended ? `${name}, recommended` : name}
        onClick={(event) => {
          event.stopPropagation()
          onSelect()
        }}
      >
        <span className="route-card__rank" aria-hidden="true">
          {rank}
        </span>
        <span className="route-card__name">{name}</span>
        {recommended && <span className="badge">Recommended</span>}
      </button>
      {recommended && <p className="route-card__reason">{reason}</p>}

      <dl className="stats">
        <Stat term="Distance" value={formatMiles(route.distance_mi)} />
        <Stat term="Driving" value={formatDuration(route.driving_s)} />
        <Stat term="Total" value={formatDuration(route.trip_s)} />
        <Stat term="Arrives" value={formatClock(route.arrival)} />
      </dl>

      <RiskStrip route={route} />

      <ul className="level-miles" aria-label="Miles by risk level">
        {SCORED_LEVELS.map((level) => {
          const miles = milesByLevel[level] ?? 0
          return (
            <li
              key={level}
              className={
                miles > 0
                  ? 'level-miles__item'
                  : 'level-miles__item level-miles__item--none'
              }
            >
              <span
                className="swatch"
                style={{ backgroundColor: riskColor(level) }}
              />
              <span className="level-miles__label">{riskLabel(level)}</span>
              <span className="level-miles__value">{formatMiles(miles)}</span>
            </li>
          )
        })}
      </ul>

      <dl className="stats stats--risk">
        <Stat
          term="Average risk"
          value={
            average_risk === null
              ? 'No checked miles'
              : `${average_risk.toFixed(2)} of 4`
          }
        />
        {unknown_miles > 0 && (
          <Stat
            term="Unknown weather"
            value={formatMiles(unknown_miles)}
            className="stat--unknown"
          />
        )}
      </dl>
    </li>
  )
}

function Stat({
  term,
  value,
  className = '',
}: {
  term: string
  value: string
  className?: string
}) {
  return (
    <div className={`stat ${className}`.trim()}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  )
}
