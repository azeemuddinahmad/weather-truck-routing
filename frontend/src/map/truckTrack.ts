// Where a route's truck is at any moment, following its driving schedule along the drawn line.
import type { PlannedRoute, RestStop } from '../api/types'

const EARTH_RADIUS_MI = 3958.7613 // the backend's mean radius
const MILES_PER_DEGREE = (EARTH_RADIUS_MI * Math.PI) / 180
// How far from a mile's proportional spot on the line a checkpoint may be matched to it.
const MATCH_WINDOW_SHARE = 0.1

type LonLat = [lon: number, lat: number]

// TruckStatus is what the truck is doing: before departure, on the road, resting or done.
export type TruckStatus = 'waiting' | 'driving' | 'resting' | 'arrived'

// TruckPosition is the truck's place, route mile and status at a moment.
export interface TruckPosition {
  lon: number
  lat: number
  mile: number
  status: TruckStatus
  rest?: RestStop['kind'] // set while resting
}

// Piecewise is a piecewise-linear function through points sorted by x.
interface Piecewise {
  xs: number[]
  ys: number[]
}

// TruckTrack is a route prepared for truckAt: built once per plan, then read every frame.
export interface TruckTrack {
  departure: number // epoch ms
  arrival: number
  distance: number // route miles
  rests: { start: number; end: number; kind: RestStop['kind'] }[]
  mileAt: Piecewise // time → route mile, from ETAs and rest stops
  alongAt: Piecewise // route mile → miles along the drawn line
  line: LonLat[]
  along: number[] // miles along the line at each of its points
}

// truckTrack prepares a route: its schedule as time → mile, and its miles pinned to the line.
// Checkpoints and rest stops pin route miles to the line, so the truck passes them on time
// even where the simplified line is shorter than the driven distance.
export function truckTrack(route: PlannedRoute): TruckTrack {
  const departure = Date.parse(route.departure)
  const arrival = Date.parse(route.arrival)
  const line = route.geometry
  const along = cumulativeMiles(line)
  const rests = route.rest_stops.map((stop) => ({
    start: Date.parse(stop.start),
    end: Date.parse(stop.end),
    kind: stop.kind,
  }))

  const times = [
    { x: departure, y: 0 },
    ...route.checkpoints.map(({ eta, mile }) => ({
      x: Date.parse(eta),
      y: mile,
    })),
    ...route.rest_stops.flatMap(({ start, end, mile }) => [
      { x: Date.parse(start), y: mile },
      { x: Date.parse(end), y: mile },
    ]),
    { x: arrival, y: route.distance_mi },
  ]

  const total = along.at(-1) ?? 0
  const places = [...route.checkpoints, ...route.rest_stops].sort(
    (a, b) => a.mile - b.mile,
  )
  const pins = [{ x: 0, y: 0 }]
  for (const { mile, lon, lat } of places) {
    const last = pins[pins.length - 1].y
    const estimate =
      route.distance_mi > 0 ? (mile / route.distance_mi) * total : 0
    const window = total * MATCH_WINDOW_SHARE
    const from = Math.max(last, estimate - window)
    pins.push({
      x: mile,
      y: Math.max(
        last,
        nearestAlong(line, along, [lon, lat], from, estimate + window),
      ),
    })
  }
  pins.push({ x: route.distance_mi, y: total })

  return {
    departure,
    arrival,
    distance: route.distance_mi,
    rests,
    mileAt: monotonic(times),
    alongAt: monotonic(pins),
    line,
    along,
  }
}

// truckAt is where the truck is at `time` (epoch ms).
export function truckAt(track: TruckTrack, time: number): TruckPosition {
  if (time <= track.departure) return place(track, 0, 'waiting')
  if (time >= track.arrival) return place(track, track.distance, 'arrived')
  const rest = track.rests.find(({ start, end }) => start <= time && time < end)
  const mile = evaluate(track.mileAt, time)
  return rest
    ? { ...place(track, mile, 'resting'), rest: rest.kind }
    : place(track, mile, 'driving')
}

// describeTruck says where a truck is, e.g. "Route 1 truck driving at mile 55".
export function describeTruck(name: string, truck: TruckPosition): string {
  const mile = Math.round(truck.mile)
  switch (truck.status) {
    case 'waiting':
      return `${name} truck at the origin`
    case 'arrived':
      return `${name} truck at the destination`
    case 'driving':
      return `${name} truck driving at mile ${mile}`
    case 'resting':
      return truck.rest === 'off_duty'
        ? `${name} truck on off-duty rest at mile ${mile}`
        : `${name} truck on a break at mile ${mile}`
  }
}

function place(
  track: TruckTrack,
  mile: number,
  status: TruckStatus,
): TruckPosition {
  const [lon, lat] = pointAlong(
    track.line,
    track.along,
    evaluate(track.alongAt, mile),
  )
  return { lon, lat, mile, status }
}

// monotonic sorts points by x and stops y falling back, which rounding in the API can cause.
function monotonic(points: { x: number; y: number }[]): Piecewise {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const xs: number[] = []
  const ys: number[] = []
  for (const { x, y } of sorted) {
    xs.push(x)
    ys.push(Math.max(y, ys.at(-1) ?? -Infinity))
  }
  return { xs, ys }
}

// evaluate reads a piecewise-linear function, flat beyond its ends.
function evaluate({ xs, ys }: Piecewise, x: number): number {
  const i = firstAtLeast(xs, x)
  if (i === 0) return ys[0]
  if (i === xs.length) return ys[ys.length - 1]
  const span = xs[i] - xs[i - 1]
  return span === 0
    ? ys[i]
    : ys[i - 1] + ((x - xs[i - 1]) / span) * (ys[i] - ys[i - 1])
}

// firstAtLeast is the index of the first sorted value ≥ x, or the length if none is.
function firstAtLeast(sorted: number[], x: number): number {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (sorted[mid] < x) low = mid + 1
    else high = mid
  }
  return low
}

function pointAlong(line: LonLat[], along: number[], miles: number): LonLat {
  const i = firstAtLeast(along, miles)
  if (i === line.length) return line[line.length - 1]
  if (i === 0 || along[i] === miles) return line[i]
  const share = (miles - along[i - 1]) / (along[i] - along[i - 1])
  const [lon0, lat0] = line[i - 1]
  const [lon1, lat1] = line[i]
  return [lon0 + (lon1 - lon0) * share, lat0 + (lat1 - lat0) * share]
}

function cumulativeMiles(line: LonLat[]): number[] {
  const along = [0]
  for (let i = 1; i < line.length; i++) {
    along.push(along[i - 1] + haversineMiles(line[i - 1], line[i]))
  }
  return along
}

function haversineMiles([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const toRad = Math.PI / 180
  const dLat = (lat2 - lat1) * toRad
  const dLon = (lon2 - lon1) * toRad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.sqrt(Math.min(h, 1)))
}

// nearestAlong is how far along the line, within [from, to] miles, it comes closest to `point`.
// Distances are planar around the point, which is close enough over a segment or two.
function nearestAlong(
  line: LonLat[],
  along: number[],
  [lon, lat]: LonLat,
  from: number,
  to: number,
): number {
  const scale = Math.cos((lat * Math.PI) / 180)
  const xy = ([pLon, pLat]: LonLat) => [
    (pLon - lon) * scale * MILES_PER_DEGREE,
    (pLat - lat) * MILES_PER_DEGREE,
  ]
  let best = { distance: Infinity, along: from }
  for (let i = 1; i < line.length; i++) {
    if (along[i] < from || along[i - 1] > to) continue
    const [ax, ay] = xy(line[i - 1])
    const [bx, by] = xy(line[i])
    const dx = bx - ax
    const dy = by - ay
    const lengthSq = dx * dx + dy * dy
    const t =
      lengthSq === 0
        ? 0
        : Math.min(Math.max(-(ax * dx + ay * dy) / lengthSq, 0), 1)
    const distance = Math.hypot(ax + t * dx, ay + t * dy)
    if (distance < best.distance) {
      best = { distance, along: along[i - 1] + t * (along[i] - along[i - 1]) }
    }
  }
  return best.along
}
