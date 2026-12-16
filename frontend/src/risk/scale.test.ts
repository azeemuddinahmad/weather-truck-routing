import { describe, expect, it } from 'vitest'
import recordedRules from '../test/fixtures/risk-rules.json'
import { RISK_LEVELS, type RiskRules } from './rules'
import { RISK_SCALE, riskLabel } from './scale'

const rules = recordedRules as RiskRules

describe('RISK_SCALE', () => {
  it("uses the API's label for every level", () => {
    for (const { level, label } of rules.levels) {
      expect(riskLabel(level)).toBe(label)
    }
  })

  it('gives every level its own colour', () => {
    const colours = RISK_LEVELS.map((level) => RISK_SCALE[level].color)
    expect(new Set(colours).size).toBe(RISK_LEVELS.length)
  })
})
