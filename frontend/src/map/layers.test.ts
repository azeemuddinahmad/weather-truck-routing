import { describe, expect, it } from 'vitest'
import { RISK_LEVELS } from '../risk/rules'
import { RISK_SCALE } from '../risk/scale'
import { RISK_COLOR } from './layers'

describe('RISK_COLOR', () => {
  it("colours each level with the risk scale's colour", () => {
    const [op, input, ...rest] = RISK_COLOR as unknown[]
    const fallback = rest.pop()
    const pairs = new Map<unknown, unknown>()
    for (let i = 0; i < rest.length; i += 2) pairs.set(rest[i], rest[i + 1])

    expect(op).toBe('match')
    expect(input).toEqual(['get', 'level'])
    for (const level of RISK_LEVELS) {
      expect(pairs.get(level)).toBe(RISK_SCALE[level].color)
    }
    expect(fallback).toBe(RISK_SCALE.unknown.color)
  })
})
