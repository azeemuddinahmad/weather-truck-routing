import { describe, expect, it, vi } from 'vitest'
import { RISK_LEVELS } from '../risk/rules'
import { RISK_SCALE } from '../risk/scale'
import {
  BASEMAP_LABEL_COLOR,
  brightenLabels,
  LAYER,
  RISK_COLOR,
} from './layers'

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

describe('brightenLabels', () => {
  it("lifts the street map's place names to read on its dark land, leaving other layers alone", () => {
    const setPaintProperty = vi.fn()
    const types: Record<string, string> = {
      water: 'fill',
      highway_name_motorway: 'symbol',
      place_city: 'symbol',
      place_outline: 'line', // a text colour on a line would be a style error
      place_state: 'symbol',
      [LAYER.checkpoints]: 'circle',
    }

    brightenLabels({
      getLayersOrder: () => Object.keys(types),
      getLayer: (id: string) => ({ type: types[id] }) as never,
      setPaintProperty,
    })

    expect(setPaintProperty.mock.calls).toEqual([
      ['place_city', 'text-color', BASEMAP_LABEL_COLOR],
      ['place_state', 'text-color', BASEMAP_LABEL_COLOR],
    ])
  })
})
