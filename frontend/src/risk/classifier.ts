// Risk classifier driven by the /api/risk-rules table; it mirrors backend/domain/risk.py exactly.
import type {
  Band,
  ConditionRule,
  Forecast,
  RiskLevel,
  RiskRules,
} from './rules'

// CheckpointRisk is a level with a reason naming the condition that decided it.
export interface CheckpointRisk {
  level: RiskLevel
  reason: string
  loadRuleApplied: boolean // true when a load rule raised the wind that decided the level
}

// RiskClassifier classifies forecasts with one rules table.
export interface RiskClassifier {
  // classify returns the worst of wind (after load rules), rain and snow, with its reason.
  classify(forecast: Forecast | null, loadLb: number): CheckpointRisk
  // level is classify's level alone, without building the reason.
  level(forecast: Forecast | null, loadLb: number): RiskLevel
}

interface Decision {
  condition: ConditionRule
  value: number
  level: RiskLevel
  raised: boolean // a load rule raised this condition's level
}

const WIND_FIELD = 'wind_mph'

// Fed the double's exact decimal digits, this rounds half-even like Python's format() does.
const NUMBER_FORMAT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 6,
  roundingMode: 'halfEven',
})

// createRiskClassifier builds a classifier for `rules`; ties go to the earlier condition.
export function createRiskClassifier(rules: RiskRules): RiskClassifier {
  const labels = new Map(rules.levels.map(({ level, label }) => [level, label]))
  // Unknown has no score, and no band or load rule ever names it.
  const scores = new Map(rules.levels.map(({ level, score }) => [level, score]))
  const score = (level: RiskLevel) => scores.get(level) ?? -1
  const label = (level: RiskLevel) => labels.get(level) ?? level

  function windAfterLoadRules(
    base: RiskLevel,
    mph: number,
    loadLb: number,
  ): RiskLevel {
    let level = base
    for (const rule of rules.load_rules) {
      const applies =
        rule.wind_min_mph <= mph &&
        mph < rule.wind_below_mph &&
        loadLb > rule.over_lb
      if (applies && score(rule.level) > score(level)) level = rule.level
    }
    return level
  }

  function decide(forecast: Forecast | null, loadLb: number): Decision | null {
    if (forecast === null) return null
    let worst: Decision | null = null
    for (const condition of rules.conditions) {
      const value = forecast[condition.forecast_field]
      if (value === null || value === undefined || Number.isNaN(value))
        return null
      const base = classifyBands(condition.bands, value)
      const level =
        condition.forecast_field === WIND_FIELD
          ? windAfterLoadRules(base, value, loadLb)
          : base
      if (worst === null || score(level) > score(worst.level)) {
        worst = { condition, value, level, raised: level !== base }
      }
    }
    return worst
  }

  return {
    classify(forecast, loadLb) {
      const decision = decide(forecast, loadLb)
      if (decision === null) {
        return {
          level: 'unknown',
          reason: `Forecast unavailable → ${label('unknown')}`,
          loadRuleApplied: false,
        }
      }
      const { condition, value, level, raised } = decision
      const load = raised ? ` + ${formatNumber(loadLb)} lb` : ''
      return {
        level,
        reason: `${condition.label} ${formatNumber(value)} ${condition.unit}${load} → ${label(level)}`,
        loadRuleApplied: raised,
      }
    },
    level(forecast, loadLb) {
      return decide(forecast, loadLb)?.level ?? 'unknown'
    },
  }
}

// classifyBands returns the level of the worst band `value` reaches, or Low below them all.
function classifyBands(bands: Band[], value: number): RiskLevel {
  let level: RiskLevel = 'low'
  for (const band of bands) {
    if (value > band.threshold || (band.inclusive && value === band.threshold))
      level = band.level
  }
  return level
}

function formatNumber(value: number): string {
  return NUMBER_FORMAT.format(value.toFixed(100) as `${number}`)
}
