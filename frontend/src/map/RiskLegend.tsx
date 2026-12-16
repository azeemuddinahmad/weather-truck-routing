import { RISK_LEVELS } from '../risk/rules'
import { riskLabel } from '../risk/scale'
import { RiskSwatch } from '../ui'

// RiskLegend is the key to the risk colours on the map.
export function RiskLegend() {
  return (
    <div className="risk-legend">
      <p className="risk-legend__title" id="risk-legend-title">
        Checkpoint risk
      </p>
      <ul aria-labelledby="risk-legend-title">
        {RISK_LEVELS.map((level) => (
          <li key={level}>
            <RiskSwatch level={level} round />
            {riskLabel(level)}
          </li>
        ))}
      </ul>
    </div>
  )
}
