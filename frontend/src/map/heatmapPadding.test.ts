import { describe, expect, it } from 'vitest'
import { haversineMiles, MILES_PER_DEGREE, type LonLat } from '../geo'
import type { HeatmapPoint } from '../heatmap/corridorHeatmap'
import { RISK_LEVELS, type RiskLevel } from '../risk/rules'
import { padCorridor } from './heatmapPadding'

const SPACING = 20 // mi
const GAUSS_COEF = 0.3989422804014327

// latticePoint is the backend corridor grid's node (row, column) at SPACING.
function latticePoint(
  row: number,
  column: number,
  level: RiskLevel,
): HeatmapPoint {
  const lat = (row * SPACING) / MILES_PER_DEGREE
  const columnDeg =
    SPACING / (MILES_PER_DEGREE * Math.cos((lat * Math.PI) / 180))
  return {
    lon: Number((column * columnDeg).toFixed(4)),
    lat: Number(lat.toFixed(4)),
    levels: Uint8Array.of(RISK_LEVELS.indexOf(level)),
  }
}

// corridor is three rows of points around 40.8° N, like the grid one spacing either side of a route.
function corridor(level: RiskLevel = 'low'): HeatmapPoint[] {
  const points: HeatmapPoint[] = []
  for (let row = 140; row <= 142; row++) {
    for (let column = -380; column <= -360; column++)
      points.push(latticePoint(row, column, level))
  }
  return points
}

// relativeDensity is MapLibre's kernel sum at `at`, for kernels 1.5 spacings wide, over a
// one-level field's weight: 1 where the field reads as its level.
function relativeDensity(points: HeatmapPoint[], at: LonLat): number {
  const radius = 1.5 * SPACING
  const intensity = 1 / (GAUSS_COEF * (Math.PI / 4.5) * 1.5 ** 2)
  return points.reduce((sum, { lon, lat }) => {
    const rho = haversineMiles(at, [lon, lat]) / radius
    return sum + GAUSS_COEF * intensity * Math.exp(-4.5 * rho * rho)
  }, 0)
}

describe('padCorridor', () => {
  it('keeps every grid point as it is', () => {
    const points = corridor()
    const padded = padCorridor(points, SPACING)

    expect(padded.slice(0, points.length)).toEqual(points)
  })

  it('rings a lone point with its lattice neighbours, carrying its levels', () => {
    // Rows' columns don't line up, so 2 or 3 nodes of each next row lie within 1.5 spacings.
    const point = latticePoint(140, -370, 'severe')
    const ring = padCorridor([point], SPACING).slice(1)

    expect(ring.length).toBeGreaterThanOrEqual(6)
    expect(ring.length).toBeLessThanOrEqual(8)
    for (const ghost of ring) {
      const miles = haversineMiles(
        [point.lon, point.lat],
        [ghost.lon, ghost.lat],
      )
      expect(miles).toBeGreaterThan(0.9 * SPACING)
      expect(miles).toBeLessThan(1.5 * SPACING)
      expect(ghost.levels).toEqual(point.levels)
    }
  })

  it('adds one ring outside the corridor, with nothing on top of a grid point or another ring point', () => {
    const points = corridor()
    const padded = padCorridor(points, SPACING)
    const ring = padded.slice(points.length)

    // At least each outer row's length again on both sides, plus the ends of each row.
    expect(ring.length).toBeGreaterThanOrEqual(21 * 2 + 3 * 2)
    for (const ghost of ring) {
      const nearest = Math.min(
        ...points.map((point) =>
          haversineMiles([ghost.lon, ghost.lat], [point.lon, point.lat]),
        ),
      )
      expect(nearest).toBeLessThanOrEqual(1.5 * SPACING)
    }
    for (const [i, a] of padded.entries()) {
      for (const b of padded.slice(i + 1)) {
        expect(haversineMiles([a.lon, a.lat], [b.lon, b.lat])).toBeGreaterThan(
          0.5 * SPACING,
        )
      }
    }
  })

  it('gives each ring point the levels of the nearest grid point', () => {
    const points = [
      latticePoint(140, -370, 'low'),
      latticePoint(140, -369, 'high'),
    ]
    const ring = padCorridor(points, SPACING).slice(2)

    for (const ghost of ring) {
      const [nearest] = [...points].sort(
        (a, b) =>
          haversineMiles([ghost.lon, ghost.lat], [a.lon, a.lat]) -
          haversineMiles([ghost.lon, ghost.lat], [b.lon, b.lat]),
      )
      expect(ghost.levels).toEqual(nearest.levels)
    }
  })

  it('makes a thin corridor read as its level out past its edge rows', () => {
    const points = corridor()
    const padded = padCorridor(points, SPACING)
    const edge = latticePoint(142, -370, 'low')
    const between = latticePoint(141, -370, 'low')
    const halfwayOut: LonLat = [
      edge.lon,
      edge.lat + (0.5 * SPACING) / MILES_PER_DEGREE,
    ]

    expect(relativeDensity(points, halfwayOut)).toBeLessThan(0.75)
    for (const at of [
      [edge.lon, edge.lat],
      [between.lon, between.lat],
      halfwayOut,
    ] as LonLat[]) {
      expect(relativeDensity(padded, at)).toBeGreaterThan(0.93)
      expect(relativeDensity(padded, at)).toBeLessThan(1.07)
    }
  })
})
