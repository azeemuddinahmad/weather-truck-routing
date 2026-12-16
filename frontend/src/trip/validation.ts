// Trip form validation; it mirrors the API's TripPlanSerializer so most mistakes never reach it.
import type { Interval, Place, TripRequest } from '../api/types'

export const MAX_LOAD_LB = 45_000 // 80,000 lb gross less the 35,000 lb empty truck
// INTERVALS are the checkpoint spacings the API accepts, in miles.
export const INTERVALS: readonly Interval[] = [10, 25, 50]

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DEPARTURE_GRACE_MS = 15 * MINUTE_MS // a "now" departure may be minutes old when sent
const DEPARTURE_HORIZON_MS = 7 * 24 * HOUR_MS
const MIN_TRIP_MI = 0.1
const EARTH_RADIUS_MI = 3958.8

// PlaceDraft is a place field: the text typed, and the suggestion picked (null until then).
export interface PlaceDraft {
  text: string
  place: Place | null
}

// TripDraft is the trip form as typed.
export interface TripDraft {
  origin: PlaceDraft
  destination: PlaceDraft
  departure: string // a datetime-local value, in the browser's zone
  load_lb: string
  interval: Interval
}

// TripField names a validated field as the API does, so its errors land in the same place.
export type TripField = Exclude<keyof TripDraft, 'interval'>

// TripErrors holds one message per invalid field.
export type TripErrors = Partial<Record<TripField, string>>

// TripValidation is the API request for a valid draft, or the errors to show.
export type TripValidation =
  { ok: true; trip: TripRequest } | { ok: false; errors: TripErrors }

// validateTrip checks a draft against the API's rules at time `now`.
export function validateTrip(draft: TripDraft, now: Date): TripValidation {
  const errors: TripErrors = {}
  const origin = checkPlace(draft.origin, 'origin', errors)
  const destination = checkPlace(draft.destination, 'destination', errors)
  if (origin && destination && distanceMi(origin, destination) < MIN_TRIP_MI)
    errors.destination = 'Destination must differ from the origin.'

  const departure = new Date(draft.departure)
  if (!draft.departure || Number.isNaN(departure.getTime()))
    errors.departure = 'Enter a departure date and time.'
  else if (departure.getTime() < now.getTime() - DEPARTURE_GRACE_MS)
    errors.departure = "Departure can't be in the past."
  else if (departure.getTime() > now.getTime() + DEPARTURE_HORIZON_MS)
    errors.departure = 'Departure must be within 7 days.'

  const load = draft.load_lb.trim() === '' ? NaN : Number(draft.load_lb)
  if (Number.isNaN(load)) errors.load_lb = 'Enter the load in pounds.'
  else if (load < 0 || load > MAX_LOAD_LB)
    errors.load_lb = 'Load must be between 0 and 45,000 lb.'

  if (!origin || !destination || Object.keys(errors).length > 0)
    return { ok: false, errors }
  return {
    ok: true,
    trip: {
      origin,
      destination,
      departure: departure.toISOString(),
      load_lb: load,
      interval_mi: draft.interval,
    },
  }
}

// nextFullHour is the first whole local hour after `now`, the form's default departure.
// Local, not UTC: in a half-hour zone a UTC hour starts at :30 on the clock.
export function nextFullHour(now: Date): Date {
  const next = new Date(now)
  next.setMinutes(0, 0, 0)
  next.setHours(next.getHours() + 1)
  return next
}

// toLocalInput formats a time as a datetime-local value in the browser's zone.
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}

// departureLimits bounds the date picker to now through 7 days ahead.
export function departureLimits(now: Date): { min: string; max: string } {
  return {
    min: toLocalInput(now),
    max: toLocalInput(new Date(now.getTime() + DEPARTURE_HORIZON_MS)),
  }
}

function checkPlace(
  draft: PlaceDraft,
  field: 'origin' | 'destination',
  errors: TripErrors,
): Place | null {
  if (draft.place) return draft.place
  errors[field] =
    draft.text.trim() === ''
      ? `Enter ${field === 'origin' ? 'an origin' : 'a destination'}.`
      : `Pick ${field === 'origin' ? 'an origin' : 'a destination'} from the suggestions.`
  return null
}

// distanceMi is the great-circle distance, as the API's check uses.
function distanceMi(a: Place, b: Place): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.sqrt(h))
}
