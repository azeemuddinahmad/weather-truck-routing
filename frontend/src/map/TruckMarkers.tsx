import { useEffect, useMemo, useRef } from 'react'
import { Marker, type MarkerInstance } from 'react-map-gl/maplibre'
import type { TripPlan } from '../api/types'
import type { ForecastClock } from '../forecast/clock'
import {
  describeTruck,
  truckAt,
  truckTrack,
  type TruckTrack,
} from './truckTrack'

// The pin's tip sits this far below its box, so the box is lifted to put the tip on the road.
const PIN_TIP: [number, number] = [0, -6]

interface TruckMarkersProps {
  plan: TripPlan
  selected: number | null
  clock: ForecastClock
}

// TruckMarkers puts a truck on each route where the driving schedule has it at the slider's time.
export function TruckMarkers({ plan, selected, clock }: TruckMarkersProps) {
  const trucks = useMemo(
    () =>
      plan.recommendation.order.flatMap((index, i) => {
        const route = plan.routes.find((planned) => planned.index === index)
        return route
          ? [{ index, name: `Route ${i + 1}`, track: truckTrack(route) }]
          : []
      }),
    [plan],
  )
  return trucks.map(({ index, name, track }) => (
    <TruckMarker
      key={index}
      name={name}
      track={track}
      selected={index === selected}
      clock={clock}
    />
  ))
}

interface TruckMarkerProps {
  name: string // the route's name, e.g. "Route 1"
  track: TruckTrack
  selected: boolean
  clock: ForecastClock
}

// TruckMarker renders where the truck is now; between renders the clock moves it on the map.
function TruckMarker({ name, track, selected, clock }: TruckMarkerProps) {
  const marker = useRef<MarkerInstance>(null)
  const badge = useRef<HTMLSpanElement>(null)
  const truck = truckAt(track, clock.time())

  useEffect(
    () =>
      clock.subscribe(() => {
        const next = truckAt(track, clock.time())
        marker.current?.setLngLat([next.lon, next.lat])
        badge.current?.setAttribute('aria-label', describeTruck(name, next))
      }),
    [clock, track, name],
  )

  return (
    <Marker
      ref={marker}
      longitude={truck.lon}
      latitude={truck.lat}
      anchor="bottom"
      offset={PIN_TIP}
      className="truck-pin"
      style={{ zIndex: selected ? 2 : 1 }}
    >
      <span
        ref={badge}
        role="img"
        aria-label={describeTruck(name, truck)}
        className={
          selected ? 'truck-marker truck-marker--selected' : 'truck-marker'
        }
      >
        <svg viewBox="0 0 16 12" aria-hidden="true">
          <rect x="0.5" y="1.5" width="9.5" height="6.5" rx="0.6" />
          <path d="M10.8 3.5h2.4l2.3 2.7v1.8h-4.7z" />
          <circle cx="3.6" cy="9.6" r="1.5" />
          <circle cx="12.6" cy="9.6" r="1.5" />
        </svg>
      </span>
    </Marker>
  )
}
