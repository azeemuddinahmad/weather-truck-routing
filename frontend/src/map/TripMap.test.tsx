/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useImperativeHandle, type ReactNode, type Ref } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TripPlan } from '../api/types'
import { createForecastClock, type ForecastClock } from '../forecast/clock'
import type { HeatmapPoint } from '../heatmap/corridorHeatmap'
import type { HeatmapState } from '../heatmap/useCorridorHeatmap'
import { RISK_LEVELS } from '../risk/rules'
import { planOf, restStopAt, routeOf, threeRoutes } from '../test/plan'
import { fitPadding } from './fitPadding'
import { checkpointPoints, routeLines, routesBounds } from './geojson'
import { padCorridor } from './heatmapPadding'
import { heatmapFeatures, heatmapWeight } from './heatmapStyle'
import { BASEMAP_LABEL_COLOR, BASEMAP_STYLE, LAYER } from './layers'
import TripMap from './TripMap'

type LonLat = [number, number]

// Vitest stubs CSS imports, so the stylesheet is read from disk.
const css = readFileSync(join(import.meta.dirname, '../index.css'), 'utf8')

// The real map needs WebGL, so a stand-in records what TripMap gives it.
const fake = vi.hoisted(() => ({
  map: {} as Record<string, unknown>,
  sources: {} as Record<string, unknown>,
  layers: {} as Record<string, Record<string, unknown>>,
  fitBounds: vi.fn(),
  setPaintProperty: vi.fn(),
  moves: [] as unknown[], // positions given to markers' setLngLat
  renders: 0, // times the map component rendered
  autoLoad: true, // whether the map loads as soon as it mounts
  onLoad: undefined as (() => void) | undefined, // loads the map when autoLoad is off
  instance: () => ({
    getLayersOrder: () => fake.styleLayers.map(({ id }) => id),
    getLayer: (id: string) =>
      fake.styleLayers.find((layer) => layer.id === id) ?? { id },
    setPaintProperty: fake.setPaintProperty,
  }), // the MapLibre map behind the component
  styleLayers: [] as { id: string; type: string }[], // the basemap's layers
}))

vi.mock('./maplibreWorker', () => ({}))
vi.mock('react-map-gl/maplibre', () => ({
  Map({
    children,
    ref,
    onLoad,
    ...props
  }: {
    children: ReactNode
    ref: Ref<unknown>
    onLoad?: (event: { target: unknown }) => void
  }) {
    fake.map = props
    fake.onLoad = () => onLoad?.({ target: fake.instance() })
    fake.renders++
    useImperativeHandle(ref, () => ({
      fitBounds: fake.fitBounds,
      // An equirectangular stand-in for the map's projection, 10 px a degree.
      project: ([lon, lat]: LonLat) => ({
        x: (lon + 180) * 10,
        y: (90 - lat) * 10,
      }),
      getContainer: () => ({ clientWidth: 800, clientHeight: 600 }),
    }))
    useEffect(() => {
      if (fake.autoLoad) onLoad?.({ target: fake.instance() })
    }, [onLoad])
    return <div data-testid="map">{children}</div>
  },
  useMap: () => ({ current: { getMap: fake.instance } }),
  Source({
    id,
    data,
    children,
  }: {
    id: string
    data: unknown
    children: ReactNode
  }) {
    fake.sources[id] = data
    return <>{children}</>
  },
  Layer(props: { id: string }) {
    fake.layers[props.id] = props
    return null
  },
  Popup({
    children,
    onClose,
    anchor,
  }: {
    children: ReactNode
    onClose: () => void
    anchor?: string
  }) {
    return (
      <div role="dialog" data-anchor={anchor}>
        {children}
        <button onClick={onClose}>Close popup</button>
      </div>
    )
  },
  Marker({
    children,
    onClick,
    ref,
    className,
    anchor,
  }: {
    children: ReactNode
    onClick?: (event: { originalEvent: Event }) => void
    ref?: Ref<unknown>
    className?: string
    anchor?: string
  }) {
    useImperativeHandle(ref, () => ({
      setLngLat: (lngLat: LonLat) => fake.moves.push(lngLat),
    }))
    return (
      <div
        className={className}
        data-anchor={anchor}
        onClick={(event) => onClick?.({ originalEvent: event.nativeEvent })}
      >
        {children}
      </div>
    )
  },
  NavigationControl: () => null,
  AttributionControl({ customAttribution }: { customAttribution: string[] }) {
    return <div data-testid="attribution">{customAttribution.join(' ')}</div>
  },
}))

// clickMap sends the map a click on the first feature of `layer` matching `properties`.
function clickMap(layer: string, properties: Record<string, unknown>) {
  const onClick = fake.map.onClick as (event: unknown) => void
  act(() => onClick({ features: [{ layer: { id: layer }, properties }] }))
}

// mapError sends the map an error event, as MapLibre emits for a failed request.
function mapError(failed: { sourceId?: string; tile?: object } = {}) {
  const onError = fake.map.onError as (event: unknown) => void
  act(() =>
    onError({ type: 'error', error: new Error('Failed to fetch'), ...failed }),
  )
}

function clockFor(plan: TripPlan): ForecastClock {
  return createForecastClock(Date.parse(plan.request.departure))
}

function readyHeatmap(plan: TripPlan): HeatmapState {
  const points: HeatmapPoint[] = [
    { lon: -111.5, lat: 40.8, levels: new Uint8Array(49) },
    {
      lon: -111.2,
      lat: 40.8,
      levels: Uint8Array.from({ length: 49 }, (_, frame) =>
        RISK_LEVELS.indexOf(frame === 2 ? 'severe' : 'low'),
      ),
    },
  ]
  return {
    status: 'ready',
    firstHour: Date.parse(plan.request.departure),
    points,
  }
}

function truckLabels() {
  return screen
    .getAllByRole('img', { name: /truck/ })
    .map((truck) => truck.getAttribute('aria-label'))
}

beforeEach(() => {
  fake.map = {}
  fake.sources = {}
  fake.layers = {}
  fake.fitBounds.mockClear()
  fake.setPaintProperty.mockClear()
  fake.moves = []
  fake.renders = 0
  fake.autoLoad = true
  fake.styleLayers = []
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TripMap', () => {
  it('draws the routes and checkpoints of a plan', () => {
    const plan = threeRoutes()
    render(<TripMap plan={plan} selected={1} onSelectRoute={vi.fn()} />)

    expect(fake.sources.routes).toEqual(routeLines(plan.routes))
    expect(fake.sources.checkpoints).toEqual(checkpointPoints(plan.routes))
    expect(fake.map.interactiveLayerIds).toEqual([
      LAYER.otherRoutesHit,
      LAYER.checkpoints,
    ])
  })

  it('highlights the selected route and shows only its checkpoints', () => {
    render(
      <TripMap plan={threeRoutes()} selected={2} onSelectRoute={vi.fn()} />,
    )

    const onSelected = ['==', ['get', 'route'], 2]
    const offSelected = ['!=', ['get', 'route'], 2]
    expect(fake.layers[LAYER.selectedRoute].filter).toEqual(onSelected)
    expect(fake.layers[LAYER.otherRoutes].filter).toEqual(offSelected)
    expect(fake.layers[LAYER.checkpoints].filter).toEqual(onSelected)
  })

  it('fits the map to the routes when a plan arrives', () => {
    const plan = threeRoutes()
    const { rerender } = render(
      <TripMap plan={null} selected={null} onSelectRoute={vi.fn()} />,
    )
    expect(fake.fitBounds).not.toHaveBeenCalled()

    rerender(<TripMap plan={plan} selected={1} onSelectRoute={vi.fn()} />)

    expect(fake.fitBounds).toHaveBeenCalledWith(
      routesBounds(plan.routes),
      expect.objectContaining({ padding: expect.anything() }),
    )
  })

  it('fits the routes clear of the panels floating over the map', () => {
    render(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )

    // The stand-in map is 800 px wide, so the trip sheet and forecast dock float over it.
    expect(fake.fitBounds).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ padding: fitPadding(800) }),
    )
  })

  it('selects another route when its line is clicked', () => {
    const onSelectRoute = vi.fn()
    render(
      <TripMap
        plan={threeRoutes()}
        selected={1}
        onSelectRoute={onSelectRoute}
      />,
    )

    clickMap(LAYER.otherRoutesHit, { route: 0 })

    expect(onSelectRoute).toHaveBeenCalledWith(0)
  })

  it('opens a checkpoint popup with its mile, ETA, weather, level and reason', () => {
    const route = routeOf(0, {
      levels: ['low', 'severe', 'low'],
      weather: (i) =>
        i === 1
          ? { wind_mph: 38, gust_mph: 52.4, rain_in_hr: 0.02, snow_in_hr: 0 }
          : null,
    })
    route.checkpoints[1].reason = 'Wind 38 mph + 42,000 lb → Severe'
    render(
      <TripMap plan={planOf([route])} selected={0} onSelectRoute={vi.fn()} />,
    )

    clickMap(LAYER.checkpoints, { route: 0, checkpoint: 1, level: 'severe' })

    const popup = within(screen.getByRole('dialog'))
    expect(popup.getByRole('heading', { name: 'Mile 25' })).toBeInTheDocument()
    expect(popup.getByText('Severe')).toBeInTheDocument()
    expect(
      popup.getByText('Wind 38 mph + 42,000 lb → Severe'),
    ).toBeInTheDocument()
    expect(popup.getByText('Thu 3:30 PM UTC')).toBeInTheDocument()
    expect(popup.getByText('38.0 mph')).toBeInTheDocument()
    expect(popup.getByText('52.4 mph')).toBeInTheDocument()
    expect(popup.getByText('0.02 in/hr')).toBeInTheDocument()
    expect(popup.getByText('0.00 in/hr')).toBeInTheDocument()

    fireEvent.click(popup.getByRole('button', { name: 'Close popup' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('forgets a popup once another route is selected', () => {
    const plan = threeRoutes()
    const { rerender } = render(
      <TripMap plan={plan} selected={1} onSelectRoute={vi.fn()} />,
    )
    clickMap(LAYER.checkpoints, { route: 1, checkpoint: 0 })
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    rerender(<TripMap plan={plan} selected={0} onSelectRoute={vi.fn()} />)
    rerender(<TripMap plan={plan} selected={1} onSelectRoute={vi.fn()} />)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows missing readings in an Unknown checkpoint popup', () => {
    render(
      <TripMap
        plan={planOf([routeOf(0, { levels: ['unknown', 'low'] })])}
        selected={0}
        onSelectRoute={vi.fn()}
      />,
    )

    clickMap(LAYER.checkpoints, { route: 0, checkpoint: 0 })

    const popup = within(screen.getByRole('dialog'))
    expect(popup.getByText('Unknown')).toBeInTheDocument()
    expect(
      popup.getByText('Forecast unavailable → Unknown'),
    ).toBeInTheDocument()
    expect(popup.getAllByText('No data')).toHaveLength(4)
  })

  it("marks the selected route's rest stops and describes one when clicked", () => {
    const plan = planOf(
      [
        routeOf(0, {
          levels: ['low', 'low', 'low', 'low', 'low'],
          restStops: [restStopAt(50, 1), restStopAt(90, 2, 'off_duty')],
        }),
        routeOf(1, { levels: ['low', 'low'], restStops: [restStopAt(10, 1)] }),
      ],
      { route_index: 0 },
    )
    render(<TripMap plan={plan} selected={0} onSelectRoute={vi.fn()} />)

    const markers = screen.getAllByRole('button', { name: /^Rest stop/ })
    expect(markers.map((marker) => marker.getAttribute('aria-label'))).toEqual([
      'Rest stop: 30 min break at mile 50',
      'Rest stop: 10 h 0 min off-duty rest at mile 90',
    ])

    fireEvent.click(markers[1])

    const popup = within(screen.getByRole('dialog'))
    expect(
      popup.getByRole('heading', { name: 'Off-duty rest' }),
    ).toBeInTheDocument()
    expect(popup.getByText('Mile 90')).toBeInTheDocument()
    expect(popup.getByText('Thu 5:00 PM UTC')).toBeInTheDocument()
    expect(popup.getByText('Fri 3:00 AM UTC')).toBeInTheDocument()
  })

  it('hangs a rest stop below the road, clear of a checkpoint about a mile away', () => {
    const plan = planOf(
      [
        routeOf(0, {
          levels: ['low', 'moderate', 'low'],
          restStops: [restStopAt(24, 0.5)],
        }),
      ],
      { route_index: 0 },
    )
    render(<TripMap plan={plan} selected={0} onSelectRoute={vi.fn()} />)

    const badge = screen.getByRole('button', { name: /^Rest stop/ })
    const pin = badge.parentElement!
    expect(pin).toHaveAttribute('data-anchor', 'top')
    expect(pin).toHaveClass('rest-pin')
    const stem = pin.querySelector<HTMLElement>('.rest-pin__stem')!
    expect(stem.compareDocumentPosition(badge)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    // The badge starts below the widest checkpoint dot, a mile (about 3 px) off at the fitted zoom.
    const paint = fake.layers[LAYER.checkpoints].paint as {
      'circle-radius': unknown[]
      'circle-stroke-width': number
    }
    const radii = paint['circle-radius'].slice(3).filter((_, i) => i % 2)
    const reach =
      Math.max(...(radii as number[])) + paint['circle-stroke-width']
    expect(parseFloat(stem.style.height)).toBeGreaterThan(reach + 3)
  })

  it('lets clicks on a rest stop’s stem through to the checkpoints beneath', () => {
    const rule = (selector: string) => {
      const start = css.indexOf(`\n${selector} {`)
      return css.slice(start, css.indexOf('}', start))
    }

    expect(rule('.rest-pin')).toMatch(/pointer-events:\s*none/)
    expect(rule('.rest-marker')).toMatch(/pointer-events:\s*auto/)
  })

  it('keys the checkpoint colours once a plan is drawn', () => {
    const { rerender } = render(
      <TripMap plan={null} selected={null} onSelectRoute={vi.fn()} />,
    )
    expect(
      screen.queryByRole('list', { name: 'Checkpoint risk' }),
    ).not.toBeInTheDocument()

    rerender(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )

    const legend = screen.getByRole('list', { name: 'Checkpoint risk' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Low', 'Moderate', 'High', 'Severe', 'No Travel', 'Unknown'])
  })

  it('credits the basemap, TomTom and Open-Meteo', () => {
    render(<TripMap plan={null} selected={null} onSelectRoute={vi.fn()} />)

    const attribution = screen.getByTestId('attribution').textContent
    expect(attribution).toContain('TomTom')
    expect(attribution).toContain('Open-Meteo')
    expect(attribution).toContain('CC BY 4.0')
    expect(fake.map.mapStyle).toBe('https://tiles.openfreemap.org/styles/dark')
  })

  it("lifts the street map's place names once it loads, so they read on the dark map", () => {
    fake.styleLayers = [
      { id: 'water', type: 'fill' },
      { id: 'place_city', type: 'symbol' },
    ]
    render(<TripMap plan={null} selected={null} onSelectRoute={vi.fn()} />)

    expect(fake.setPaintProperty).toHaveBeenCalledWith(
      'place_city',
      'text-color',
      BASEMAP_LABEL_COLOR,
    )
    expect(fake.setPaintProperty).not.toHaveBeenCalledWith(
      'water',
      expect.anything(),
      expect.anything(),
    )
  })

  it('opens a checkpoint popup in a corner clear of the route, toward the middle of the map', () => {
    // Route 1 runs due east below and right of the map's middle, so the popup opens up-left.
    render(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )

    clickMap(LAYER.checkpoints, { route: 1, checkpoint: 1 })

    expect(screen.getByRole('dialog')).toHaveAttribute(
      'data-anchor',
      'bottom-right',
    )
  })

  it('opens a popup toward the open map, away from the trip sheet floating over its left side', () => {
    // Mile 25 is at x 516 of the 800 px map: right of its middle, left of the uncovered part's.
    const route = routeOf(0, {
      levels: ['low', 'low', 'low'],
      start: [-128.75, 40.76],
    })
    render(
      <TripMap plan={planOf([route])} selected={0} onSelectRoute={vi.fn()} />,
    )

    clickMap(LAYER.checkpoints, { route: 0, checkpoint: 1 })

    expect(screen.getByRole('dialog')).toHaveAttribute(
      'data-anchor',
      'bottom-left',
    )
  })
})

describe('TripMap heatmap', () => {
  it("draws a ready heatmap under the routes at the slider's frame", () => {
    const plan = threeRoutes()
    const heatmap = readyHeatmap(plan)
    const clock = clockFor(plan)
    act(() => clock.set(150)) // 2.5 h in: the hour ending at departure + 3 h
    render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        heatmap={heatmap}
        clock={clock}
      />,
    )

    // The grid, padded with a ring so the corridor reads as its level to its edge.
    expect(fake.sources.heatmap).toEqual(
      heatmapFeatures(
        padCorridor(
          heatmap.status === 'ready' ? heatmap.points : [],
          plan.corridor_grid.spacing_mi,
        ),
      ),
    )
    const layer = fake.layers[LAYER.heatmap]
    expect(layer).toMatchObject({
      type: 'heatmap',
      beforeId: LAYER.otherRoutesHit,
    })
    expect((layer.paint as Record<string, unknown>)['heatmap-weight']).toEqual(
      heatmapWeight(3),
    )
  })

  it("slips the heatmap under the street map's labels, so place names stay legible", () => {
    fake.styleLayers = [
      { id: 'water', type: 'fill' },
      { id: 'road', type: 'line' },
      { id: 'place-label', type: 'symbol' },
      { id: 'poi-label', type: 'symbol' },
      { id: LAYER.otherRoutesHit, type: 'line' },
    ]
    const plan = threeRoutes()
    render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        heatmap={readyHeatmap(plan)}
        clock={clockFor(plan)}
      />,
    )

    expect(fake.layers[LAYER.heatmap].beforeId).toBe('place-label')
  })

  it('adds the heatmap only once the map has loaded, so the routes are there to go under', () => {
    fake.autoLoad = false
    const plan = threeRoutes()
    render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        heatmap={readyHeatmap(plan)}
        clock={clockFor(plan)}
      />,
    )
    expect(fake.sources.heatmap).toBeUndefined()

    act(() => fake.onLoad?.())

    expect(fake.sources.heatmap).toBeDefined()
  })

  it('leaves the heatmap off while it loads or is unavailable', () => {
    const plan = threeRoutes()
    const { rerender } = render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        heatmap={{ status: 'loading' }}
        clock={clockFor(plan)}
      />,
    )
    rerender(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        heatmap={{ status: 'unavailable', reason: 'refused' }}
        clock={clockFor(plan)}
      />,
    )

    expect(fake.sources.heatmap).toBeUndefined()
    expect(fake.sources.routes).toEqual(routeLines(plan.routes))
  })

  it('swaps only the weight on the map as the slider moves, without re-rendering', () => {
    const plan = threeRoutes()
    const clock = clockFor(plan)
    render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        heatmap={readyHeatmap(plan)}
        clock={clock}
      />,
    )
    const renders = fake.renders
    const data = fake.sources.heatmap

    act(() => clock.set(120))
    act(() => clock.set(105)) // still the hour ending at departure + 2 h

    expect(fake.setPaintProperty.mock.calls).toEqual([
      [LAYER.heatmap, 'heatmap-weight', heatmapWeight(2)],
    ])
    expect(fake.renders).toBe(renders)
    expect(fake.sources.heatmap).toBe(data)
  })
})

describe('TripMap trucks', () => {
  it('puts a truck on each route, named by rank, at the origin at departure', () => {
    const plan = threeRoutes()
    render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        clock={clockFor(plan)}
      />,
    )

    expect(truckLabels()).toEqual([
      'Route 1 truck at the origin',
      'Route 2 truck at the origin',
      'Route 3 truck at the origin',
    ])
  })

  it('moves the trucks with the slider without re-rendering the map', () => {
    const plan = threeRoutes()
    const clock = clockFor(plan)
    render(
      <TripMap
        plan={plan}
        selected={1}
        onSelectRoute={vi.fn()}
        clock={clock}
      />,
    )
    const renders = fake.renders

    act(() => clock.set(60)) // 50 mi at the fixtures' 50 mph

    expect(truckLabels()).toEqual([
      'Route 1 truck driving at mile 50',
      'Route 2 truck driving at mile 50',
      'Route 3 truck driving at mile 50',
    ])
    expect(fake.moves).toHaveLength(3)
    const [lon, lat] = fake.moves[0] as LonLat
    expect(lon).toBeCloseTo(-111.9 + 50 / 69, 4) // route 1 starts at -111.9, 40.9
    expect(lat).toBeCloseTo(40.9, 6)
    expect(fake.renders).toBe(renders)
  })

  it("highlights the selected route's truck", () => {
    const plan = threeRoutes()
    render(
      <TripMap
        plan={plan}
        selected={2}
        onSelectRoute={vi.fn()}
        clock={clockFor(plan)}
      />,
    )

    const selected = screen.getByRole('img', { name: /^Route 2 truck/ })
    expect(selected).toHaveClass('truck-marker--selected')
    expect(screen.getByRole('img', { name: /^Route 1 truck/ })).not.toHaveClass(
      'truck-marker--selected',
    )
  })
})

describe('TripMap basemap', () => {
  it('says so and draws on a plain background when the street map fails to load', () => {
    fake.autoLoad = false
    render(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )
    expect(fake.map.mapStyle).toBe(BASEMAP_STYLE)

    mapError()

    expect(screen.getByRole('alert')).toHaveTextContent(
      "The street map couldn't load",
    )
    expect(fake.map.mapStyle).toMatchObject({ version: 8, sources: {} })
  })

  it("says so when the street map's data fails after its style loads, keeping the style", () => {
    render(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )

    mapError({ sourceId: 'openmaptiles' })

    expect(screen.getByRole('alert')).toHaveTextContent(
      "The street map couldn't load",
    )
    expect(fake.map.mapStyle).toBe(BASEMAP_STYLE)
  })

  it('shrugs off a failed street map tile, before or after the map loads', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    fake.autoLoad = false
    render(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )

    mapError({ sourceId: 'openmaptiles', tile: {} })
    act(() => fake.onLoad?.())
    mapError({ sourceId: 'openmaptiles', tile: {} })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(fake.map.mapStyle).toBe(BASEMAP_STYLE)
    expect(consoleError).toHaveBeenCalledTimes(2)
  })

  it('keeps quiet about errors that are not the street map', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <TripMap plan={threeRoutes()} selected={1} onSelectRoute={vi.fn()} />,
    )

    mapError({ sourceId: 'routes' })
    mapError()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(consoleError).toHaveBeenCalledTimes(2)
  })
})
