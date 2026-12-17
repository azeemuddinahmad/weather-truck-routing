import { describe, expect, it } from 'vitest'
import type { HeatmapPoint } from '../heatmap/corridorHeatmap'
import { RISK_LEVELS, type RiskLevel } from '../risk/rules'
import { riskColor } from '../risk/scale'
import {
  HEATMAP_COLOR,
  HEATMAP_INTENSITY,
  HEATMAP_WEIGHTS,
  heatmapFeatures,
  heatmapKeyGradient,
  heatmapRadius,
  heatmapWeight,
} from './heatmapStyle'

const GAUSS_COEF = 0.3989422804014327 // MapLibre's heatmap kernel peak

function pointOf(lon: number, lat: number, levels: RiskLevel[]): HeatmapPoint {
  return {
    lon,
    lat,
    levels: Uint8Array.from(levels, (level) => RISK_LEVELS.indexOf(level)),
  }
}

// valueOf reads a number, or a ['*', …] of numbers and ['get', name] lookups in `properties`.
function valueOf(output: unknown, properties: Record<string, number>): number {
  if (typeof output === 'number') return output
  const [op, ...args] = output as [string, ...unknown[]]
  if (op === 'get') return properties[args[0] as string]
  if (op === '*') {
    return args.reduce<number>(
      (product, arg) => product * valueOf(arg, properties),
      1,
    )
  }
  throw new Error(`can't read ${op}`)
}

// interpolateAt reads an ['interpolate', curve, input, x0, y0, x1, y1, …] expression at x.
function interpolateAt(
  expression: unknown,
  x: number,
  properties: Record<string, number> = {},
): number {
  const [, curve, , ...flat] = expression as [
    string,
    unknown[],
    unknown,
    ...unknown[],
  ]
  const stops = flat.map((stop, i) =>
    i % 2 ? valueOf(stop, properties) : (stop as number),
  )
  const base = curve[0] === 'exponential' ? (curve[1] as number) : 1
  for (let i = 2; i < stops.length; i += 2) {
    const [x0, y0, x1, y1] = stops.slice(i - 2, i + 2)
    if (x <= x1) {
      const t =
        base === 1
          ? (x - x0) / (x1 - x0)
          : (base ** (x - x0) - 1) / (base ** (x1 - x0) - 1)
      return y0 + t * (y1 - y0)
    }
  }
  throw new Error(`${x} is past the last stop`)
}

describe('heatmapFeatures', () => {
  it('puts each grid point on the map with its level code for every frame', () => {
    const features = heatmapFeatures([
      pointOf(-105, 39, ['low', 'severe', 'unknown']),
      pointOf(-104.5, 39.2, ['no_travel', 'moderate', 'high']),
    ])

    expect(features.type).toBe('FeatureCollection')
    expect(
      features.features.map((feature) => feature.geometry.coordinates),
    ).toEqual([
      [-105, 39],
      [-104.5, 39.2],
    ])
    expect(features.features[0].properties).toMatchObject({
      f0: 0,
      f1: 3,
      f2: 5,
    })
    expect(features.features[1].properties).toMatchObject({
      f0: 4,
      f1: 1,
      f2: 2,
    })
  })

  it("carries each point's Mercator scale, which grows with latitude", () => {
    const [equator, sixty] = heatmapFeatures([
      pointOf(-105, 0, ['low']),
      pointOf(-105, 60, ['low']),
    ]).features

    expect(equator.properties.mercator).toBeCloseTo(1, 9)
    expect(sixty.properties.mercator).toBeCloseTo(2, 9)
  })
})

describe('heatmapWeight', () => {
  it("weighs each point by its level in the slider's frame", () => {
    const [op, input, ...rest] = heatmapWeight(7) as unknown[]
    const fallback = rest.pop()
    const weights = new Map<unknown, unknown>()
    for (let i = 0; i < rest.length; i += 2) weights.set(rest[i], rest[i + 1])

    expect(op).toBe('match')
    expect(input).toEqual(['get', 'f7'])
    RISK_LEVELS.forEach((level, code) => {
      expect(weights.get(code) ?? fallback).toBe(HEATMAP_WEIGHTS[level])
    })
  })

  it('rises in even steps from Low to No Travel at 1, and leaves Unknown unshaded', () => {
    const scored = RISK_LEVELS.filter((level) => level !== 'unknown').map(
      (level) => HEATMAP_WEIGHTS[level],
    )
    const steps = scored.map((weight, i) => weight - (scored[i - 1] ?? 0))

    expect(steps.every((step) => Math.abs(step - steps[0]) < 1e-9)).toBe(true)
    expect(scored.at(-1)).toBe(1)
    expect(HEATMAP_WEIGHTS.unknown).toBe(0)
  })
})

describe('heatmapRadius', () => {
  // A point's Mercator scale is 1 / cos(latitude), as heatmapFeatures gives it.
  const at = (latitude: number) => ({
    mercator: 1 / Math.cos((latitude * Math.PI) / 180),
  })

  it('spans 1.5 grid spacings at every zoom, so the points blend into one field', () => {
    // At 40° N a Web Mercator pixel at zoom 6 covers 1 / 1.7178 mi (512-px world tiles).
    const radius = heatmapRadius(20)

    expect(interpolateAt(radius, 6, at(40))).toBeCloseTo(1.5 * 20 * 1.7178, 1)
    expect(interpolateAt(radius, 7, at(40))).toBeCloseTo(
      2 * interpolateAt(radius, 6, at(40)),
      6,
    )
    expect(interpolateAt(radius, 4.5, at(40))).toBeCloseTo(
      interpolateAt(radius, 6, at(40)) / 2 ** 1.5,
      6,
    )
  })

  it("follows each point's latitude, so a north–south corridor reads evenly", () => {
    const radius = heatmapRadius(20)

    expect(interpolateAt(radius, 6, at(60))).toBeCloseTo(
      interpolateAt(radius, 6, at(0)) * 2,
      6,
    )
  })
})

describe('heatmap density', () => {
  // densityAt sums MapLibre's Gaussian kernels over an even lattice, as its shader does.
  function densityAt(x: number, y: number, weight: number) {
    const spacing = 40 // px
    const radius = 1.5 * spacing
    let density = 0
    for (let i = -20; i <= 20; i++) {
      for (let j = -20; j <= 20; j++) {
        const rho = Math.hypot(i * spacing - x, j * spacing - y) / radius
        density +=
          weight * HEATMAP_INTENSITY * GAUSS_COEF * Math.exp(-4.5 * rho * rho)
      }
    }
    return density
  }

  it('reads as the weight of a field at one level, on and between grid points', () => {
    // Kernels 1.5 spacings wide leave a ripple of about 3% between points and cells.
    for (const weight of [0.2, 0.6, 1]) {
      for (const [x, y] of [
        [0, 0],
        [20, 0],
        [20, 20],
      ]) {
        expect(Math.abs(densityAt(x, y, weight) / weight - 1)).toBeLessThan(
          0.035,
        )
      }
    }
  })
})

describe('HEATMAP_COLOR', () => {
  const [op, curve, input, ...flat] = HEATMAP_COLOR as unknown[]
  const stops: [number, string][] = []
  for (let i = 0; i < flat.length; i += 2) {
    stops.push([flat[i] as number, flat[i + 1] as string])
  }
  const rgbOf = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')
  // bandAlpha is the alpha a level's colour band holds on the map.
  const bandAlpha = (level: RiskLevel) => {
    const band = stops.find(
      ([density]) => Math.abs(density - HEATMAP_WEIGHTS[level]) <= 0.05,
    )
    return Number(/, ([\d.]+)\)$/.exec(band?.[1] ?? '')?.[1])
  }

  it('ramps over the heatmap density', () => {
    expect(op).toBe('interpolate')
    expect(curve).toEqual(['linear'])
    expect(input).toEqual(['heatmap-density'])
    expect(stops.map(([density]) => density)).toEqual(
      stops.map(([density]) => density).sort((a, b) => a - b),
    )
  })

  it('fades out below Low', () => {
    expect(stops[0]).toEqual([0, `rgba(${rgbOf(riskColor('low'))}, 0)`])
  })

  it("holds each level's risk colour on a band around its weight", () => {
    for (const level of RISK_LEVELS.filter((level) => level !== 'unknown')) {
      const weight = HEATMAP_WEIGHTS[level]
      const band = stops.filter(
        ([density]) => Math.abs(density - weight) <= 0.05,
      )
      expect(band.length).toBeGreaterThanOrEqual(2)
      expect(Math.min(...band.map(([density]) => density))).toBeLessThan(weight)
      expect(Math.max(...band.map(([density]) => density))).toBeGreaterThan(
        weight,
      )
      for (const [, colour] of band) {
        expect(colour).toMatch(
          new RegExp(`^rgba\\(${rgbOf(riskColor(level))}, 0?\\.\\d+\\)$`),
        )
      }
    }
  })

  it('shows calm Low as a visible band that every higher level clearly outshines', () => {
    // Fainter than this, Low's green all but vanishes on the near-black basemap.
    expect(bandAlpha('low')).toBeGreaterThanOrEqual(0.4)
    for (const level of ['moderate', 'high', 'severe', 'no_travel'] as const) {
      expect(bandAlpha(level)).toBeGreaterThanOrEqual(bandAlpha('low') + 0.2)
    }
  })
})

describe('heatmapKeyGradient', () => {
  it('shows the same bands as the map, Low to No Travel, in solid colours', () => {
    const gradient = heatmapKeyGradient()

    expect(gradient).toMatch(/^linear-gradient\(to right, /)
    const colours = [...gradient.matchAll(/#[0-9a-f]{6}/g)].map(([hex]) => hex)
    expect(colours).toEqual(
      RISK_LEVELS.filter((level) => level !== 'unknown').map(riskColor),
    )
    expect(gradient).toContain(`${riskColor('low')} 0%`)
    expect(gradient).toContain('100%)')
  })
})
