// A ring of padding around the corridor grid, so the heatmap's kernels sum at its edge
// as they do inside it, and each route's corridor reads as its level all the way across.
import { haversineMiles, MILES_PER_DEGREE } from '../geo'
import type { HeatmapPoint } from '../heatmap/corridorHeatmap'

const RING_SPACINGS = 1.5 // a node's lattice neighbours all lie within this many spacings

interface RingPoint {
  point: HeatmapPoint
  miles: number // to the grid point it copies
}

// padCorridor returns the grid's points, then every free lattice node next to one of them,
// carrying the levels of its nearest grid point. The lattice is the backend's corridor grid:
// rows `spacingMi` apart, and nodes `spacingMi` apart along each row.
export function padCorridor(
  points: readonly HeatmapPoint[],
  spacingMi: number,
): HeatmapPoint[] {
  const rowDeg = spacingMi / MILES_PER_DEGREE
  const columnDeg = (row: number) =>
    spacingMi / (MILES_PER_DEGREE * Math.cos((row * rowDeg * Math.PI) / 180))
  const rowOf = (lat: number) => Math.round(lat / rowDeg)
  const columnOf = (row: number, lon: number) =>
    Math.round(lon / columnDeg(row))

  const taken = new Set(
    points.map(({ lon, lat }) => `${rowOf(lat)}:${columnOf(rowOf(lat), lon)}`),
  )
  const ring = new Map<string, RingPoint>()
  for (const source of points) {
    const row = rowOf(source.lat)
    const ownLon = columnOf(row, source.lon) * columnDeg(row)
    for (const rowStep of [-1, 0, 1]) {
      const next = row + rowStep
      const nearest = columnOf(next, source.lon)
      for (const column of [nearest - 1, nearest, nearest + 1]) {
        const key = `${next}:${column}`
        if (taken.has(key)) continue
        // Offsets from the source keep the ring true to it despite the API's rounded spacing.
        const lon = source.lon + column * columnDeg(next) - ownLon
        const lat = source.lat + rowStep * rowDeg
        const miles = haversineMiles([source.lon, source.lat], [lon, lat])
        if (miles > RING_SPACINGS * spacingMi) continue
        const held = ring.get(key)
        if (!held || miles < held.miles) {
          ring.set(key, { point: { lon, lat, levels: source.levels }, miles })
        }
      }
    }
  }
  return [...points, ...[...ring.values()].map(({ point }) => point)]
}
