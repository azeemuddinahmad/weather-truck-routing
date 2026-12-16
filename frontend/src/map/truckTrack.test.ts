import { describe, expect, it } from 'vitest'
import type { PlannedRoute } from '../api/types'
import { restStopAt, routeOf } from '../test/plan'
import { describeTruck, truckAt, truckTrack } from './truckTrack'

const HOUR_MS = 3_600_000
const START_LON = -111.9 // routeOf's default start, heading east along 40.76° N

function hoursAfter(route: PlannedRoute, hours: number): number {
  return Date.parse(route.departure) + hours * HOUR_MS
}

function iso(ms: number): string {
  return new Date(ms).toISOString().replace('.000', '')
}

// routeWithRest is 200 mi at 50 mph with checkpoints every 25 mi and a rest at mile 100 (2 h in).
function routeWithRest(kind: 'break' | 'off_duty' = 'break'): PlannedRoute {
  const route = routeOf(0, { levels: Array(9).fill('low') })
  const rest = restStopAt(100, 2, kind)
  const restHours = (Date.parse(rest.end) - Date.parse(rest.start)) / HOUR_MS
  // The schedule's ETAs include the rest: a checkpoint where it starts is reached as it starts.
  route.checkpoints = route.checkpoints.map((checkpoint) => ({
    ...checkpoint,
    eta: iso(
      hoursAfter(
        route,
        checkpoint.mile / 50 + (checkpoint.mile > 100 ? restHours : 0),
      ),
    ),
  }))
  route.rest_stops = [rest]
  route.arrival = iso(hoursAfter(route, 4 + restHours))
  return route
}

// lonAt is where routeOf puts mile `mile` (69 mi a degree), before it rounds to 5 decimals.
function lonAt(mile: number): number {
  return START_LON + mile / 69
}

describe('truckAt', () => {
  it('waits at the origin until departure', () => {
    const route = routeWithRest()
    const track = truckTrack(route)

    for (const hours of [-3, 0]) {
      const truck = truckAt(track, hoursAfter(route, hours))
      expect(truck).toMatchObject({ status: 'waiting', mile: 0 })
      expect([truck.lon, truck.lat]).toEqual(route.geometry[0])
    }
  })

  it('drives at the pace of the checkpoint ETAs', () => {
    const route = routeWithRest()
    const track = truckTrack(route)

    const truck = truckAt(track, hoursAfter(route, 1.1))

    expect(truck.status).toBe('driving')
    expect(truck.mile).toBeCloseTo(55, 6)
    expect(truck.lon).toBeCloseTo(lonAt(55), 4)
    expect(truck.lat).toBeCloseTo(40.76, 6)
  })

  it('stays still at the rest stop for the whole rest', () => {
    const route = routeWithRest()
    const track = truckTrack(route)
    const stop = route.rest_stops[0]

    for (const hours of [2, 2.25, 2.4999]) {
      const truck = truckAt(track, hoursAfter(route, hours))
      expect(truck).toMatchObject({ status: 'resting', rest: 'break' })
      expect(truck.mile).toBeCloseTo(100, 6)
      expect(truck.lon).toBeCloseTo(stop.lon, 4)
      expect(truck.lat).toBeCloseTo(stop.lat, 4)
    }
  })

  it('names an off-duty rest', () => {
    const route = routeWithRest('off_duty')
    const track = truckTrack(route)

    expect(truckAt(track, hoursAfter(route, 7))).toMatchObject({
      status: 'resting',
      rest: 'off_duty',
      mile: 100,
    })
  })

  it('drives on from where the rest ended', () => {
    const route = routeWithRest()
    const track = truckTrack(route)

    const truck = truckAt(track, hoursAfter(route, 3))

    expect(truck.status).toBe('driving')
    expect(truck.mile).toBeCloseTo(125, 6)
    expect(truck.lon).toBeCloseTo(lonAt(125), 4)
  })

  it('parks at the destination once it arrives', () => {
    const route = routeWithRest()
    const track = truckTrack(route)

    for (const hours of [4.5, 30]) {
      const truck = truckAt(track, hoursAfter(route, hours))
      expect(truck).toMatchObject({ status: 'arrived', mile: 200 })
      expect([truck.lon, truck.lat]).toEqual(route.geometry.at(-1))
    }
  })

  it('follows the drawn line round a bend, not the straight chord', () => {
    // Near the equator a degree is about 69.09 mi either way: east 1°, then north 1°.
    const route = routeOf(0, { levels: ['low', 'low', 'low'] })
    const leg = 69.09
    route.distance_mi = 2 * leg
    route.geometry = [
      [0, 0],
      [1, 0],
      [1, 1],
    ]
    route.checkpoints = route.checkpoints.map((checkpoint, i) => ({
      ...checkpoint,
      mile: i * leg,
      lon: i === 0 ? 0 : 1,
      lat: i === 2 ? 1 : 0,
      eta: iso(hoursAfter(route, i)),
    }))
    route.arrival = iso(hoursAfter(route, 2))
    const track = truckTrack(route)

    const corner = truckAt(track, hoursAfter(route, 1))
    expect(corner.lon).toBeCloseTo(1, 4)
    expect(corner.lat).toBeCloseTo(0, 4)
    const north = truckAt(track, hoursAfter(route, 1.5))
    expect(north.lon).toBeCloseTo(1, 4)
    expect(north.lat).toBeCloseTo(0.5, 3)
  })
})

describe('describeTruck', () => {
  it('says where the truck is and what it is doing', () => {
    const at = { lon: 0, lat: 0 }
    expect(
      describeTruck('Route 1', { ...at, mile: 0, status: 'waiting' }),
    ).toBe('Route 1 truck at the origin')
    expect(
      describeTruck('Route 2', { ...at, mile: 54.6, status: 'driving' }),
    ).toBe('Route 2 truck driving at mile 55')
    expect(
      describeTruck('Route 1', {
        ...at,
        mile: 100,
        status: 'resting',
        rest: 'off_duty',
      }),
    ).toBe('Route 1 truck on off-duty rest at mile 100')
    expect(
      describeTruck('Route 3', { ...at, mile: 200, status: 'arrived' }),
    ).toBe('Route 3 truck at the destination')
  })
})
