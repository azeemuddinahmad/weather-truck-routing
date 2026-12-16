import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibreWorker'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AttributionControl,
  Layer,
  Map,
  Marker,
  NavigationControl,
  Popup,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from 'react-map-gl/maplibre'
import type { PlannedRoute, TripPlan } from '../api/types'
import {
  checkpointPoints,
  findCheckpoint,
  routeLines,
  routesBounds,
} from './geojson'
import { BASEMAP_STYLE, checkpointLayer, LAYER, routeLayers } from './layers'
import { CheckpointDetails, RestStopDetails } from './MapPopups'
import { describeRestStop } from './restStops'

const CONTINENTAL_US = { longitude: -98.6, latitude: 39.8, zoom: 3.4 }
const FIT_OPTIONS = { padding: 48, duration: 900 }
const INTERACTIVE_LAYERS = [LAYER.otherRoutesHit, LAYER.checkpoints]
const NO_ROUTES: PlannedRoute[] = []
// The basemap style credits OpenFreeMap and OpenStreetMap itself.
const ATTRIBUTION = [
  'Routes <a href="https://www.tomtom.com/" target="_blank" rel="noopener">© TomTom</a>',
  'Weather <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)',
]

type PopupTarget =
  { kind: 'checkpoint'; index: number } | { kind: 'rest'; index: number }

interface OpenPopup {
  plan: TripPlan
  route: number
  target: PopupTarget
}

interface TripMapProps {
  plan: TripPlan | null
  selected: number | null // the highlighted route's index
  onSelectRoute: (index: number) => void
  children?: ReactNode // more layers or markers, drawn above the routes unless given a beforeId
}

// TripMap draws the plan's routes, the selected one's checkpoints and rest stops, and popups.
export default function TripMap({
  plan,
  selected,
  onSelectRoute,
  children,
}: TripMapProps) {
  const mapRef = useRef<MapRef>(null)
  const [loaded, setLoaded] = useState(false)
  const [hovering, setHovering] = useState(false)
  const [popup, setPopup] = useState<OpenPopup | null>(null)

  const routes = plan?.routes ?? NO_ROUTES
  const lines = useMemo(() => routeLines(routes), [routes])
  const points = useMemo(() => checkpointPoints(routes), [routes])
  const route = routes.find((planned) => planned.index === selected)
  // A popup belongs to one plan and route; selecting another hides it.
  const target =
    popup && popup.plan === plan && popup.route === selected
      ? popup.target
      : null

  useEffect(() => {
    if (loaded && plan)
      mapRef.current?.fitBounds(routesBounds(plan.routes), FIT_OPTIONS)
  }, [loaded, plan])

  function open(next: PopupTarget) {
    if (plan && selected !== null)
      setPopup({ plan, route: selected, target: next })
  }

  function onClick(event: MapLayerMouseEvent) {
    const feature = event.features?.[0]
    if (!feature) {
      setPopup(null)
      return
    }
    const properties = feature.properties as Record<string, unknown>
    if (feature.layer.id === LAYER.checkpoints) {
      if (findCheckpoint(routes, properties))
        open({ kind: 'checkpoint', index: properties.checkpoint as number })
    } else if (typeof properties.route === 'number') {
      onSelectRoute(properties.route)
    }
  }

  return (
    <Map
      ref={mapRef}
      initialViewState={CONTINENTAL_US}
      mapStyle={BASEMAP_STYLE}
      attributionControl={false}
      interactiveLayerIds={INTERACTIVE_LAYERS}
      cursor={hovering ? 'pointer' : 'grab'}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onClick={onClick}
      onLoad={() => setLoaded(true)}
    >
      <NavigationControl position="top-right" showCompass={false} />
      <AttributionControl
        position="bottom-right"
        compact
        customAttribution={ATTRIBUTION}
      />

      <Source id="routes" type="geojson" data={lines}>
        {routeLayers(selected).map((layer) => (
          <Layer key={layer.id} {...layer} />
        ))}
      </Source>
      <Source id="checkpoints" type="geojson" data={points}>
        <Layer {...checkpointLayer(selected)} />
      </Source>

      {route?.rest_stops.map((stop, index) => (
        <Marker
          key={stop.start}
          longitude={stop.lon}
          latitude={stop.lat}
          anchor="center"
          onClick={(event) => {
            // Keep the map's own click from closing the popup this opens.
            event.originalEvent.stopPropagation()
            open({ kind: 'rest', index })
          }}
        >
          <button
            type="button"
            className="rest-marker"
            aria-label={`Rest stop: ${describeRestStop(stop)}`}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <rect x="3" y="2.5" width="2" height="7" rx="0.5" />
              <rect x="7" y="2.5" width="2" height="7" rx="0.5" />
            </svg>
          </button>
        </Marker>
      ))}

      {route && target && (
        <MapPopup
          route={route}
          target={target}
          onClose={() => setPopup(null)}
        />
      )}

      {children}
    </Map>
  )
}

function MapPopup({
  route,
  target,
  onClose,
}: {
  route: PlannedRoute
  target: PopupTarget
  onClose: () => void
}) {
  const place =
    target.kind === 'checkpoint'
      ? route.checkpoints[target.index]
      : route.rest_stops[target.index]
  if (!place) return null
  return (
    <Popup
      longitude={place.lon}
      latitude={place.lat}
      offset={12}
      maxWidth="280px"
      closeOnClick={false}
      onClose={onClose}
    >
      {target.kind === 'checkpoint' ? (
        <CheckpointDetails checkpoint={route.checkpoints[target.index]} />
      ) : (
        <RestStopDetails stop={route.rest_stops[target.index]} />
      )}
    </Popup>
  )
}
