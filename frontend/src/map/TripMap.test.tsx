import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useImperativeHandle, type ReactNode, type Ref } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planOf, restStopAt, routeOf, threeRoutes } from '../test/plan'
import { checkpointPoints, routeLines, routesBounds } from './geojson'
import { LAYER } from './layers'
import TripMap from './TripMap'

// The real map needs WebGL, so a stand-in records what TripMap gives it.
const fake = vi.hoisted(() => ({
  map: {} as Record<string, unknown>,
  sources: {} as Record<string, unknown>,
  layers: {} as Record<string, Record<string, unknown>>,
  fitBounds: vi.fn(),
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
    onLoad?: () => void
  }) {
    fake.map = props
    useImperativeHandle(ref, () => ({ fitBounds: fake.fitBounds }))
    useEffect(() => onLoad?.(), [onLoad])
    return <div data-testid="map">{children}</div>
  },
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
  Popup({ children, onClose }: { children: ReactNode; onClose: () => void }) {
    return (
      <div role="dialog">
        {children}
        <button onClick={onClose}>Close popup</button>
      </div>
    )
  },
  Marker({
    children,
    onClick,
  }: {
    children: ReactNode
    onClick: (event: { originalEvent: Event }) => void
  }) {
    return (
      <div onClick={(event) => onClick({ originalEvent: event.nativeEvent })}>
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

beforeEach(() => {
  fake.map = {}
  fake.sources = {}
  fake.layers = {}
  fake.fitBounds.mockClear()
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

  it('credits the basemap, TomTom and Open-Meteo', () => {
    render(<TripMap plan={null} selected={null} onSelectRoute={vi.fn()} />)

    const attribution = screen.getByTestId('attribution').textContent
    expect(attribution).toContain('TomTom')
    expect(attribution).toContain('Open-Meteo')
    expect(attribution).toContain('CC BY 4.0')
    expect(fake.map.mapStyle).toBe(
      'https://tiles.openfreemap.org/styles/positron',
    )
  })
})
