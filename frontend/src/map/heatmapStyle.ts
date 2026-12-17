// Corridor heatmap style: grid points weighted by their level in the slider's frame.
import type { FeatureCollection, Point } from 'geojson'
import type { ExpressionSpecification } from 'maplibre-gl'
import type { LayerProps } from 'react-map-gl/maplibre'
import { mercatorScale } from '../geo'
import type { CorridorGrid, HeatmapPoint } from '../heatmap/corridorHeatmap'
import { RISK_LEVELS, type RiskLevel } from '../risk/rules'
import { riskColor } from '../risk/scale'
import { LAYER } from './layers'

// HeatmapProps holds a point's level code (an index into RISK_LEVELS) per frame, f0 … f48,
// and its Web Mercator scale, `mercator`, which sizes its kernel.
export type HeatmapProps = Record<string, number>

// HEATMAP_WEIGHTS rises evenly from Low to No Travel; Unknown adds nothing, so it shows as a gap.
export const HEATMAP_WEIGHTS: Readonly<Record<RiskLevel, number>> = {
  low: 0.2,
  moderate: 0.4,
  high: 0.6,
  severe: 0.8,
  no_travel: 1,
  unknown: 0,
}

// On the dark map calm Low is a quiet green band and the rest glow, so the stretches that matter stand out.
const ALPHA: Readonly<Partial<Record<RiskLevel, number>>> = {
  low: 0.4,
  moderate: 0.7,
}
const RISK_ALPHA = 0.9
const BAND = 0.04 // half-width of each level's flat colour band, in density
const OPACITY = 0.85
const SCORED = RISK_LEVELS.filter((level) => level !== 'unknown')

const RADIUS_SPACINGS = 1.5 // wide enough to blend the lattice, narrow enough to keep a lone point's level
const GAUSS_COEF = 0.3989422804014327 // MapLibre's kernel peaks here and falls as exp(-4.5 ρ²), ρ in radii
// HEATMAP_INTENSITY divides out an even lattice's kernel sum, GAUSS_COEF·π/4.5·(r/s)², so a
// one-level field's density is its weight and the colour ramp reads levels, not crowding.
export const HEATMAP_INTENSITY =
  1 / (GAUSS_COEF * (Math.PI / 4.5) * RADIUS_SPACINGS ** 2)

const EARTH_CIRCUMFERENCE_MI = 24_901.46 // equatorial, as Web Mercator measures it
const WORLD_PX = 512 // MapLibre's world width at zoom 0
const MAX_ZOOM = 24
// Past this a 5–50 mi lattice says nothing, and kernels outgrow mobile GPUs' float range.
const HEATMAP_MAX_ZOOM = 13

// heatmapFeatures puts every grid point on the map with its level code for each frame.
export function heatmapFeatures(
  points: readonly HeatmapPoint[],
): FeatureCollection<Point, HeatmapProps> {
  return {
    type: 'FeatureCollection',
    features: points.map(({ lon, lat, levels }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        ...Object.fromEntries(
          Array.from(levels, (code, frame) => [`f${frame}`, code]),
        ),
        mercator: mercatorScale(lat),
      },
    })),
  }
}

// heatmapWeight weighs each point by its level in `frame`; the slider swaps only this.
export function heatmapWeight(frame: number): ExpressionSpecification {
  // A spread can't satisfy the match tuple's type, hence the cast.
  return [
    'match',
    ['get', `f${frame}`],
    ...SCORED.flatMap((level) => [
      RISK_LEVELS.indexOf(level),
      HEATMAP_WEIGHTS[level],
    ]),
    HEATMAP_WEIGHTS.unknown,
  ] as unknown as ExpressionSpecification
}

// heatmapRadius is RADIUS_SPACINGS grid spacings in pixels at every zoom and at each point's
// latitude, where Web Mercator draws the miles-even lattice wider apart the further north.
export function heatmapRadius(spacingMi: number): ExpressionSpecification {
  const radius =
    (RADIUS_SPACINGS * spacingMi * WORLD_PX) / EARTH_CIRCUMFERENCE_MI
  const scaled = (pixels: number) => ['*', pixels, ['get', 'mercator']]
  return [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    0,
    scaled(radius),
    MAX_ZOOM,
    scaled(radius * 2 ** MAX_ZOOM),
  ] as unknown as ExpressionSpecification
}

// HEATMAP_COLOR holds each level's colour on a band around its weight, blending between bands
// and fading out below Low, so small ripples in density never tint a level toward the next.
export const HEATMAP_COLOR = [
  'interpolate',
  ['linear'],
  ['heatmap-density'],
  0,
  rgba(riskColor('low'), 0),
  ...SCORED.flatMap((level) => {
    const colour = rgba(riskColor(level), ALPHA[level] ?? RISK_ALPHA)
    const weight = HEATMAP_WEIGHTS[level]
    return [weight - BAND, colour, weight + BAND, colour]
  }),
] as unknown as ExpressionSpecification

// heatmapKeyGradient is the map's bands as a CSS gradient from Low to No Travel, for its key.
export function heatmapKeyGradient(): string {
  const low = HEATMAP_WEIGHTS.low
  const span = HEATMAP_WEIGHTS.no_travel - low
  const at = (density: number) =>
    `${Math.round(Math.min(Math.max((density - low) / span, 0), 1) * 100)}%`
  const stops = SCORED.map((level) => {
    const weight = HEATMAP_WEIGHTS[level]
    return `${riskColor(level)} ${at(weight - BAND)} ${at(weight + BAND)}`
  })
  return `linear-gradient(to right, ${stops.join(', ')})`
}

// heatmapLayer styles the corridor grid for `frame`, sized to its spacing.
export function heatmapLayer(grid: CorridorGrid, frame: number): LayerProps {
  return {
    id: LAYER.heatmap,
    type: 'heatmap',
    maxzoom: HEATMAP_MAX_ZOOM,
    paint: {
      'heatmap-weight': heatmapWeight(frame),
      'heatmap-intensity': HEATMAP_INTENSITY,
      'heatmap-radius': heatmapRadius(grid.spacing_mi),
      'heatmap-color': HEATMAP_COLOR,
      'heatmap-opacity': OPACITY,
    },
  }
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}
