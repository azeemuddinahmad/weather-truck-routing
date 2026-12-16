import type { PlannedRoute } from '../api/types'
import { formatClock } from '../format'
import { riskColor, riskLabel } from '../risk/scale'
import { describeRuns, riskRuns } from './strip'

// RiskStrip draws a route's risk mile by mile, with its rest stops as ticks.
export function RiskStrip({ route }: { route: PlannedRoute }) {
  const runs = riskRuns(route.segments)
  const share = (miles: number) => `${(miles / route.distance_mi) * 100}%`

  return (
    <figure className="risk-strip">
      <div
        className="risk-strip__bar"
        role="img"
        aria-label={`Risk by mile: ${describeRuns(runs)}`}
      >
        {runs.map((run) => (
          <span
            key={run.start}
            className={`risk-strip__run risk-strip__run--${run.level}`}
            style={{
              left: share(run.start),
              width: share(run.end - run.start),
              backgroundColor: riskColor(run.level),
            }}
            title={`${riskLabel(run.level)}, mile ${Math.round(run.start)}–${Math.round(run.end)}`}
          />
        ))}
        {route.rest_stops.map((stop) => (
          <span
            key={stop.start}
            className="risk-strip__rest"
            style={{ left: share(stop.mile) }}
            title={`Rest at mile ${Math.round(stop.mile)}, ${formatClock(stop.start)}`}
          />
        ))}
      </div>
      <figcaption className="risk-strip__scale" aria-hidden="true">
        <span>Mile 0</span>
        <span>Mile {Math.round(route.distance_mi)}</span>
      </figcaption>
    </figure>
  )
}
