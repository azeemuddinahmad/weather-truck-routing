// Map layers for routes and checkpoints; their data never changes with the selection, only filters do.
import type {
  ExpressionSpecification,
  FilterSpecification,
  Map as MapLibreMap,
  StyleSpecification,
} from 'maplibre-gl'
import type { LayerProps } from 'react-map-gl/maplibre'
import { RISK_LEVELS } from '../risk/rules'
import { riskColor } from '../risk/scale'

// BASEMAP_STYLE is OpenFreeMap's near-black Dark, so the heatmap and risk colours stand out.
export const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/dark'
// FALLBACK_STYLE is a plain background, so routes still draw if the street map can't load.
export const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#0f141b' },
    },
  ],
}
// BASEMAP_LABEL_COLOR lifts Dark's place names from 3.4:1 to 6.8:1 on its land, still dimmer than the data.
export const BASEMAP_LABEL_COLOR = '#8f9aa6'
const SELECTED_ROUTE_COLOR = '#eef7ff' // a lit road, brighter than any risk colour
const SELECTED_GLOW_COLOR = '#4ea8ff' // index.css's --signal-glow, as on the selected card
const OTHER_ROUTE_COLOR = '#74839a'
const CASING_COLOR = '#06090d' // dark, so lines and dots lift off the heatmap

// SOURCE names the map's own data sources; any other belongs to the street map.
export const SOURCE = {
  heatmap: 'heatmap',
  routes: 'routes',
  checkpoints: 'checkpoints',
} as const

// LAYER names TripMap's layers, bottom to top; the heatmap goes under the street map's labels.
export const LAYER = {
  heatmap: 'corridor-heatmap',
  otherRoutesHit: 'routes-other-hit',
  otherRoutesCasing: 'routes-other-casing',
  otherRoutes: 'routes-other',
  selectedRouteCasing: 'route-selected-casing',
  selectedRoute: 'route-selected',
  checkpoints: 'checkpoints',
} as const

// brightenLabels recolours the street map's place names, Dark's `place_*` symbol layers, once it
// loads; a text colour on any other layer type would be a style error, read as a failed basemap.
export function brightenLabels(
  map: Pick<MapLibreMap, 'getLayersOrder' | 'getLayer' | 'setPaintProperty'>,
) {
  for (const id of map.getLayersOrder()) {
    if (id.startsWith('place_') && map.getLayer(id)?.type === 'symbol')
      map.setPaintProperty(id, 'text-color', BASEMAP_LABEL_COLOR)
  }
}

// RISK_COLOR colours a feature by its `level` property with the risk scale.
// A spread can't satisfy the match tuple's type, hence the cast.
export const RISK_COLOR = [
  'match',
  ['get', 'level'],
  ...RISK_LEVELS.flatMap((level) => [level, riskColor(level)]),
  riskColor('unknown'),
] as unknown as ExpressionSpecification

// No route has index -1, so with nothing selected every route counts as "other".
function onRoute(index: number | null): FilterSpecification {
  return ['==', ['get', 'route'], index ?? -1]
}

function offRoute(index: number | null): FilterSpecification {
  return ['!=', ['get', 'route'], index ?? -1]
}

const ROUND = { 'line-join': 'round', 'line-cap': 'round' } as const

// routeLayers styles the routes source, bottom to top, for the selected route.
export function routeLayers(selected: number | null): LayerProps[] {
  const others = offRoute(selected)
  const chosen = onRoute(selected)
  return [
    {
      // An invisible, wide line makes the thin alternatives easy to click.
      id: LAYER.otherRoutesHit,
      type: 'line',
      filter: others,
      layout: ROUND,
      paint: {
        'line-color': OTHER_ROUTE_COLOR,
        'line-width': 18,
        'line-opacity': 0,
      },
    },
    {
      id: LAYER.otherRoutesCasing,
      type: 'line',
      filter: others,
      layout: ROUND,
      paint: { 'line-color': CASING_COLOR, 'line-width': 7 },
    },
    {
      id: LAYER.otherRoutes,
      type: 'line',
      filter: others,
      layout: ROUND,
      paint: { 'line-color': OTHER_ROUTE_COLOR, 'line-width': 3.5 },
    },
    {
      // On the dark map the selected route's casing is a soft glow.
      id: LAYER.selectedRouteCasing,
      type: 'line',
      filter: chosen,
      layout: ROUND,
      paint: {
        'line-color': SELECTED_GLOW_COLOR,
        'line-width': 14,
        'line-blur': 7,
        'line-opacity': 0.7,
      },
    },
    {
      id: LAYER.selectedRoute,
      type: 'line',
      filter: chosen,
      layout: ROUND,
      paint: { 'line-color': SELECTED_ROUTE_COLOR, 'line-width': 4.5 },
    },
  ]
}

// CHECKPOINT_DOT is a checkpoint dot's size in px: its radius at zoom 9 and up, and its casing.
export const CHECKPOINT_DOT = { maxRadius: 8, stroke: 2 } as const

// checkpointLayer draws the selected route's checkpoints, coloured by risk level.
export function checkpointLayer(selected: number | null): LayerProps {
  return {
    id: LAYER.checkpoints,
    type: 'circle',
    filter: onRoute(selected),
    paint: {
      'circle-color': RISK_COLOR,
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        4,
        4.5,
        9,
        CHECKPOINT_DOT.maxRadius,
      ],
      'circle-stroke-color': CASING_COLOR,
      'circle-stroke-width': CHECKPOINT_DOT.stroke,
    },
  }
}
