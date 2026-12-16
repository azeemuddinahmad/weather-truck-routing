import { describe, expect, it, vi } from 'vitest'
import {
  departureLimits,
  nextFullHour,
  toLocalInput,
  validateTrip,
  type TripDraft,
} from './validation'

// Vitest runs with TZ=UTC, so datetime-local values below are UTC.
const NOW = new Date('2026-12-17T14:20:00Z')
const CHICAGO = { label: 'Chicago, IL', lat: 41.8781, lon: -87.6298 }
const DENVER = { label: 'Denver, CO', lat: 39.7392, lon: -104.9903 }

function draft(overrides: Partial<TripDraft> = {}): TripDraft {
  return {
    origin: { text: CHICAGO.label, place: CHICAGO },
    destination: { text: DENVER.label, place: DENVER },
    departure: '2026-12-17T15:00',
    load_lb: '42000',
    interval: 25,
    ...overrides,
  }
}

function errorsOf(trip: TripDraft) {
  const result = validateTrip(trip, NOW)
  return result.ok ? {} : result.errors
}

describe('validateTrip', () => {
  it('turns a valid draft into the API request', () => {
    expect(validateTrip(draft({ interval: 50 }), NOW)).toEqual({
      ok: true,
      trip: {
        origin: CHICAGO,
        destination: DENVER,
        departure: '2026-12-17T15:00:00.000Z',
        load_lb: 42_000,
        interval_mi: 50,
      },
    })
  })

  it('asks for places that are missing or typed but not picked', () => {
    expect(
      errorsOf(
        draft({
          origin: { text: '  ', place: null },
          destination: { text: 'Denv', place: null },
        }),
      ),
    ).toEqual({
      origin: 'Enter an origin.',
      destination: 'Pick a destination from the suggestions.',
    })
  })

  it('rejects a destination at the origin', () => {
    const nextDoor = { ...CHICAGO, label: 'Chicago Loop', lat: 41.879 }

    expect(
      errorsOf(draft({ destination: { text: 'Loop', place: nextDoor } })),
    ).toEqual({ destination: 'Destination must differ from the origin.' })
  })

  it.each([
    ['', 'Enter a departure date and time.'],
    ['not a date', 'Enter a departure date and time.'],
    ['2026-12-17T14:04', "Departure can't be in the past."],
    ['2026-12-24T14:21', 'Departure must be within 7 days.'],
  ])('rejects departure %j', (departure, message) => {
    expect(errorsOf(draft({ departure }))).toEqual({ departure: message })
  })

  it.each(['2026-12-17T14:05', '2026-12-24T14:20'])(
    'accepts departure %s at the edge of the window',
    (departure) => {
      expect(errorsOf(draft({ departure }))).toEqual({})
    },
  )

  it.each([
    ['', 'Enter the load in pounds.'],
    ['heavy', 'Enter the load in pounds.'],
    ['-1', 'Load must be between 0 and 45,000 lb.'],
    ['45001', 'Load must be between 0 and 45,000 lb.'],
  ])('rejects load %j', (load, message) => {
    expect(errorsOf(draft({ load_lb: load }))).toEqual({ load_lb: message })
  })

  it.each(['0', '45000', '12500.5'])('accepts load %s', (load) => {
    expect(errorsOf(draft({ load_lb: load }))).toEqual({})
  })
})

describe('departure helpers', () => {
  it('rounds up to the next full hour', () => {
    expect(nextFullHour(NOW).toISOString()).toBe('2026-12-17T15:00:00.000Z')
    expect(nextFullHour(new Date('2026-12-17T15:00:00Z')).toISOString()).toBe(
      '2026-12-17T16:00:00.000Z',
    )
  })

  it('rounds to a full local hour in a half-hour zone', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata')
    try {
      expect(toLocalInput(nextFullHour(NOW))).toBe('2026-12-17T20:00')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('formats a local datetime-local value', () => {
    expect(toLocalInput(new Date('2026-01-05T09:07:00Z'))).toBe(
      '2026-01-05T09:07',
    )
  })

  it('limits the picker to now through 7 days ahead', () => {
    expect(departureLimits(NOW)).toEqual({
      min: '2026-12-17T14:20',
      max: '2026-12-24T14:20',
    })
  })
})
