import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibreWorker'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AttributionControl,
  Layer,
  Map,
  Marker,
  NavigationControl,
  Popup,
  Source,
  type ErrorEvent,
  type MapLayerMouseEvent,
  type MapRef,
} from 'react-map-gl/maplibre'
import type { Checkpoint, PlannedRoute, RestStop, TripPlan } from '../api/types'
import type { ForecastClock } from '../forecast/clock'
import type { HeatmapState } from '../heatmap/useCorridorHeatmap'
import {
  checkpointPoints,
  findCheckpoint,
  routeLines,
  routesBounds,
} from './geojson'
import { fitPadding } from './fitPadding'
import { HeatmapLayer } from './HeatmapLayer'
import {
  BASEMAP_STYLE,
  brightenLabels,
  CHECKPOINT_DOT,
  checkpointLayer,
  FALLBACK_STYLE,
  LAYER,
  routeLayers,
  SOURCE,
} from './layers'
import { CheckpointDetails, RestStopDetails } from './MapPopups'
import { popupAnchor, routeNeighbours, type PopupAnchor } from './popupAnchor'
import { describeRestStop } from './restStops'
import { RiskLegend } from './RiskLegend'
import { TruckMarkers } from './TruckMarkers'

const CONTINENTAL_US = { longitude: -98.6, latitude: 39.8, zoom: 3.4 }
const FIT_DURATION_MS = 900
const INTERACTIVE_LAYERS = [LAYER.otherRoutesHit, LAYER.checkpoints]
// Hangs rest badges below the road, clear of the trucks above and a checkpoint dot a mile off.
const REST_PIN_DROP_PX = CHECKPOINT_DOT.maxRadius + CHECKPOINT_DOT.stroke + 4
const NO_ROUTES: PlannedRoute[] = []
// The basemap style credits OpenFreeMap and OpenStreetMap itself.
const ATTRIBUTION = [
  'Routes <a href="https://www.tomtom.com/" target="_blank" rel="noopener">© TomTom</a>',
  'Weather <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)',
]

const OWN_SOURCES: ReadonlySet<string> = new Set(Object.values(SOURCE))
const TROUBLE: Record<MapTrouble, string> = {
  basemap:
    "The street map couldn't load. Routes, checkpoints and weather still show; reload the page to try again.",
  map: "The map couldn't start in this browser. The route list still compares every route.",
}

// MapTrouble is why the map can't show everything: its street map, or the map itself.
type MapTrouble = 'basemap' | 'map'

type PopupTarget =
  | { kind: 'checkpoint'; checkpoint: Checkpoint }
  | { kind: 'rest'; stop: RestStop }

interface OpenPopup {
  plan: TripPlan
  route: number
  target: PopupTarget
  anchor?: PopupAnchor
}

interface TripMapProps {
  plan: TripPlan | null
  selected: number | null // the highlighted route's index
  onSelectRoute: (index: number) => void
  heatmap?: HeatmapState | null // the plan's corridor heatmap, drawn once ready
  clock?: ForecastClock | null // the plan's slider time, which the heatmap and trucks follow
}

// TripMap draws the plan's routes, heatmap and trucks, the selected route's checkpoints
// and rest stops, popups, the risk legend, and any trouble with the map.
export default function TripMap({
  plan,
  selected,
  onSelectRoute,
  heatmap = null,
  clock = null,
}: TripMapProps) {
  const mapRef = useRef<MapRef>(null)
  const [loaded, setLoaded] = useState(false)
  const [hovering, setHovering] = useState(false)
  const [popup, setPopup] = useState<OpenPopup | null>(null)
  const [trouble, setTrouble] = useState<MapTrouble | null>(null)
  const [plainStyle, setPlainStyle] = useState(false)

  const routes = plan?.routes ?? NO_ROUTES
  const lines = useMemo(() => routeLines(routes), [routes])
  const points = useMemo(() => checkpointPoints(routes), [routes])
  const route = routes.find((planned) => planned.index === selected)
  // A popup belongs to one plan and route; a new plan or selection closes it for good.
  if (popup && (popup.plan !== plan || popup.route !== selected)) setPopup(null)
  const target = popup?.target

  useEffect(() => {
    const map = mapRef.current
    if (!loaded || !plan || !map) return
    map.fitBounds(routesBounds(plan.routes), {
      padding: fitPadding(map.getContainer().clientWidth),
      duration: FIT_DURATION_MS,
    })
  }, [loaded, plan])

  function open(next: PopupTarget) {
    if (plan && selected !== null)
      setPopup({ plan, route: selected, target: next, anchor: anchorFor(next) })
  }

  // anchorFor opens a popup in a corner the route doesn't cross, so neighbours stay clickable,
  // toward the middle of the map the panels leave uncovered.
  function anchorFor(next: PopupTarget): PopupAnchor | undefined {
    const map = mapRef.current
    if (!map || !route) return undefined
    const place = next.kind === 'checkpoint' ? next.checkpoint : next.stop
    const [from, to] = routeNeighbours(route, place.mile).map((point) =>
      map.project(point),
    )
    const at = map.project([place.lon, place.lat])
    const { clientWidth, clientHeight } = map.getContainer()
    const open = fitPadding(clientWidth)
    return popupAnchor(
      [to.x - from.x, to.y - from.y],
      [
        (open.left + clientWidth - open.right) / 2 - at.x,
        (open.top + clientHeight - open.bottom) / 2 - at.y,
      ],
    )
  }

  function onError(event: ErrorEvent) {
    // A map that couldn't be created (no WebGL) reports with no target.
    if (event.target === null) {
      setTrouble('map')
      return
    }
    // A lone tile can fail and retry; our own sources, and glyphs once loaded, aren't the street map.
    const { sourceId, tile } = event as ErrorEvent & {
      sourceId?: string
      tile?: unknown
    }
    if (tile || (sourceId ? OWN_SOURCES.has(sourceId) : loaded)) {
      console.error(event.error)
      return
    }
    // With no source named before load, the style itself failed: use a plain background.
    if (!sourceId) setPlainStyle(true)
    setTrouble('basemap')
  }

  function onClick(event: MapLayerMouseEvent) {
    const feature = event.features?.[0]
    if (!feature) {
      setPopup(null)
      return
    }
    const properties = feature.properties as Record<string, unknown>
    if (feature.layer.id === LAYER.checkpoints) {
      const checkpoint = findCheckpoint(routes, properties)
      if (checkpoint) open({ kind: 'checkpoint', checkpoint })
    } else if (typeof properties.route === 'number') {
      onSelectRoute(properties.route)
    }
  }

  return (
    <>
      <Map
        ref={mapRef}
        initialViewState={CONTINENTAL_US}
        mapStyle={plainStyle ? FALLBACK_STYLE : BASEMAP_STYLE}
        attributionControl={false}
        interactiveLayerIds={INTERACTIVE_LAYERS}
        cursor={hovering ? 'pointer' : 'grab'}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        onClick={onClick}
        onLoad={(event) => {
          brightenLabels(event.target)
          setLoaded(true)
        }}
        onError={onError}
      >
        <NavigationControl position="top-right" showCompass={false} />
        <AttributionControl
          position="bottom-right"
          compact
          customAttribution={ATTRIBUTION}
        />

        <Source id={SOURCE.routes} type="geojson" data={lines}>
          {routeLayers(selected).map((layer) => (
            <Layer key={layer.id} {...layer} />
          ))}
        </Source>
        <Source id={SOURCE.checkpoints} type="geojson" data={points}>
          <Layer {...checkpointLayer(selected)} />
        </Source>
        {loaded && plan && clock && heatmap?.status === 'ready' && (
          <HeatmapLayer
            heatmap={heatmap}
            grid={plan.corridor_grid}
            clock={clock}
          />
        )}

        {route?.rest_stops.map((stop) => (
          <Marker
            key={stop.start}
            longitude={stop.lon}
            latitude={stop.lat}
            anchor="top"
            className="rest-pin"
            onClick={(event) => {
              // Keep the map's own click from closing the popup this opens.
              event.originalEvent.stopPropagation()
              open({ kind: 'rest', stop })
            }}
          >
            <span
              className="rest-pin__stem"
              style={{ height: REST_PIN_DROP_PX }}
            />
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

        {plan && clock && (
          <TruckMarkers plan={plan} selected={selected} clock={clock} />
        )}

        {target && (
          <MapPopup
            target={target}
            anchor={popup?.anchor}
            onClose={() => setPopup(null)}
          />
        )}
      </Map>
      <div className="map-overlays">
        {trouble && (
          <p role="alert" className="map-notice">
            {TROUBLE[trouble]}
          </p>
        )}
        {plan && <RiskLegend />}
      </div>
    </>
  )
}

function MapPopup({
  target,
  anchor,
  onClose,
}: {
  target: PopupTarget
  anchor?: PopupAnchor
  onClose: () => void
}) {
  const place = target.kind === 'checkpoint' ? target.checkpoint : target.stop
  return (
    <Popup
      longitude={place.lon}
      latitude={place.lat}
      anchor={anchor}
      offset={12}
      maxWidth="280px"
      closeOnClick={false}
      onClose={onClose}
    >
      {target.kind === 'checkpoint' ? (
        <CheckpointDetails checkpoint={target.checkpoint} />
      ) : (
        <RestStopDetails stop={target.stop} />
      )}
    </Popup>
  )
}
