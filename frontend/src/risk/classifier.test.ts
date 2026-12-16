import { describe, expect, it } from 'vitest'
import golden from '../../../shared/risk-golden-cases.json'
import recordedRules from '../test/fixtures/risk-rules.json'
import { createRiskClassifier } from './classifier'
import type { Forecast, RiskLevel, RiskRules } from './rules'

interface GoldenCase {
  name: string
  forecast: Forecast | null
  load_lb: number
  level: RiskLevel
  reason: string
  load_rule_applied: boolean
}

// Recorded from GET /api/risk-rules, so these cases run against the table the backend serves.
const rules = recordedRules as RiskRules
const cases = golden.cases as GoldenCase[]
const calm: Forecast = { wind_mph: 5, rain_in_hr: 0, snow_in_hr: 0 }

describe('createRiskClassifier', () => {
  const classifier = createRiskClassifier(rules)

  it.each(cases)('matches the golden case: $name', (golden) => {
    expect(classifier.classify(golden.forecast, golden.load_lb)).toEqual({
      level: golden.level,
      reason: golden.reason,
      loadRuleApplied: golden.load_rule_applied,
    })
  })

  it.each(cases)('gives the same level alone: $name', (golden) => {
    expect(classifier.level(golden.forecast, golden.load_lb)).toBe(golden.level)
  })

  it('treats a NaN reading as missing', () => {
    const risk = classifier.classify({ ...calm, snow_in_hr: NaN }, 10_000)

    expect(risk).toEqual({
      level: 'unknown',
      reason: 'Forecast unavailable → Unknown',
      loadRuleApplied: false,
    })
  })

  it("rounds a reading's exact value half-even to 6 decimals, as Python does", () => {
    expect(
      classifier.classify({ ...calm, wind_mph: 0.0078125 }, 0).reason,
    ).toBe('Wind 0.007812 mph → Low')
    expect(
      classifier.classify({ ...calm, wind_mph: 2.7616875 }, 0).reason,
    ).toBe('Wind 2.761687 mph → Low')
  })

  it('reads thresholds, labels and load rules from the payload', () => {
    const custom: RiskRules = {
      ...rules,
      levels: rules.levels.map((info) =>
        info.level === 'high' ? { ...info, label: 'Risky' } : info,
      ),
      conditions: rules.conditions.map((condition) =>
        condition.forecast_field === 'wind_mph'
          ? {
              ...condition,
              label: 'Gale',
              bands: [{ level: 'high', threshold: 10, inclusive: true }],
            }
          : condition,
      ),
      load_rules: [
        {
          wind_min_mph: 10,
          wind_below_mph: 20,
          over_lb: 1_000,
          level: 'no_travel',
        },
      ],
    }
    const customClassifier = createRiskClassifier(custom)

    expect(customClassifier.classify({ ...calm, wind_mph: 12 }, 0)).toEqual({
      level: 'high',
      reason: 'Gale 12 mph → Risky',
      loadRuleApplied: false,
    })
    expect(customClassifier.classify({ ...calm, wind_mph: 12 }, 1_500)).toEqual(
      {
        level: 'no_travel',
        reason: 'Gale 12 mph + 1,500 lb → No Travel',
        loadRuleApplied: true,
      },
    )
  })
})
