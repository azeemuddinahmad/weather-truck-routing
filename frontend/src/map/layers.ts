// Map layers for routes and checkpoints; their data never changes with the selection, only filters do.
import type { FilterSpecification } from 'maplibre-gl'
import type { LayerProps } from 'react-map-gl/maplibre'
import { RISK_COLOR } from './geojson'

export const BASEMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'
export const SELECTED_ROUTE_COLOR = '#1d4f91' // interstate-shield blue
const OTHER_ROUTE_COLOR = '#7d8794'
const CASING_COLOR = '#ffffff'

// LAYER names every layer, bottom to top; a heatmap goes below LAYER.otherRoutesHit.
export const LAYER = {
  otherRoutesHit: 'routes-other-hit',
  otherRoutesCasing: 'routes-other-casing',
  otherRoutes: 'routes-other',
  selectedRouteCasing: 'route-selected-casing',
  selectedRoute: 'route-selected',
  checkpoints: 'checkpoints',
} as const

// onRoute keeps the features of route `index`; offRoute keeps the others.
export function onRoute(index: number | null): FilterSpecification {
  return ['==', ['get', 'route'], index ?? -1]
}

export function offRoute(index: number | null): FilterSpecification {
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
      paint: { 'line-color': OTHER_ROUTE_COLOR, 'line-width': 4 },
    },
    {
      id: LAYER.selectedRouteCasing,
      type: 'line',
      filter: chosen,
      layout: ROUND,
      paint: { 'line-color': CASING_COLOR, 'line-width': 10 },
    },
    {
      id: LAYER.selectedRoute,
      type: 'line',
      filter: chosen,
      layout: ROUND,
      paint: { 'line-color': SELECTED_ROUTE_COLOR, 'line-width': 6 },
    },
  ]
}

// checkpointLayer draws the selected route's checkpoints, coloured by risk level.
export function checkpointLayer(selected: number | null): LayerProps {
  return {
    id: LAYER.checkpoints,
    type: 'circle',
    filter: onRoute(selected),
    paint: {
      'circle-color': RISK_COLOR,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4.5, 9, 8],
      'circle-stroke-color': CASING_COLOR,
      'circle-stroke-width': 2,
    },
  }
}
