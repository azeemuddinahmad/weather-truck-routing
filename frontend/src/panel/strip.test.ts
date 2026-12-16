import { describe, expect, it } from 'vitest'
import { describeRuns, riskRuns } from './strip'

describe('riskRuns', () => {
  it('merges neighbouring segments at the same level', () => {
    const runs = riskRuns([
      { start_mile: 0, end_mile: 25, level: 'low' },
      { start_mile: 25, end_mile: 50, level: 'low' },
      { start_mile: 50, end_mile: 75, level: 'severe' },
      { start_mile: 75, end_mile: 90.5, level: 'unknown' },
      { start_mile: 90.5, end_mile: 100, level: 'low' },
    ])

    expect(runs).toEqual([
      { level: 'low', start: 0, end: 50 },
      { level: 'severe', start: 50, end: 75 },
      { level: 'unknown', start: 75, end: 90.5 },
      { level: 'low', start: 90.5, end: 100 },
    ])
  })

  it('has no runs without segments', () => {
    expect(riskRuns([])).toEqual([])
  })
})

describe('describeRuns', () => {
  it('reads the strip out in miles', () => {
    expect(
      describeRuns([
        { level: 'low', start: 0, end: 50 },
        { level: 'no_travel', start: 50, end: 75.4 },
      ]),
    ).toBe('Low from mile 0 to 50, No Travel from mile 50 to 75')
  })
})
