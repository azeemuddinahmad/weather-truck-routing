import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, planTrip, suggestPlaces, warmUp } from './client'
import type { TripRequest } from './types'

const TRIP: TripRequest = {
  origin: { label: 'Chicago, IL', lat: 41.8781, lon: -87.6298 },
  destination: { label: 'Denver, CO', lat: 39.7392, lon: -104.9903 },
  departure: '2026-12-17T15:00:00.000Z',
  load_lb: 42_000,
  interval_mi: 25,
}

function stubFetch(answer: () => Promise<Response>) {
  const fetchMock = vi.fn(answer)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('warmUp', () => {
  it('calls the health endpoint and ignores a failure', async () => {
    const fetchMock = stubFetch(async () => {
      throw new TypeError('offline')
    })

    expect(() => warmUp()).not.toThrow()
    expect(fetchMock).toHaveBeenCalledWith('/api/health')
  })
})

describe('suggestPlaces', () => {
  it('returns the places matching the typed text', async () => {
    const places = [{ label: 'Chicago, IL', lat: 41.88, lon: -87.63 }]
    const fetchMock = stubFetch(async () => Response.json({ results: places }))
    const signal = new AbortController().signal

    await expect(suggestPlaces('Chi cago', signal)).resolves.toEqual(places)
    expect(fetchMock).toHaveBeenCalledWith('/api/places/suggest?q=Chi+cago', {
      signal,
    })
  })

  it("rejects with the server's message", async () => {
    stubFetch(async () =>
      Response.json({ error: 'TomTom is unavailable' }, { status: 502 }),
    )

    await expect(suggestPlaces('Chicago')).rejects.toThrow(
      'TomTom is unavailable',
    )
  })
})

describe('planTrip', () => {
  it('posts the trip as JSON and returns the plan', async () => {
    const plan = { routes: [], notices: [] }
    const fetchMock = stubFetch(async () => Response.json(plan))

    await expect(planTrip(TRIP)).resolves.toEqual(plan)
    expect(fetchMock).toHaveBeenCalledWith('/api/trips/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(TRIP),
      signal: undefined,
    })
  })

  it('maps validation errors to their fields, nested ones included', async () => {
    stubFetch(async () =>
      Response.json(
        {
          departure: ["Departure can't be in the past."],
          origin: { lat: ['Ensure this value is less than or equal to 90.'] },
        },
        { status: 400 },
      ),
    )

    const error = await planTrip(TRIP).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      message: 'Check the highlighted fields.',
      fieldErrors: {
        departure: "Departure can't be in the past.",
        origin: 'Ensure this value is less than or equal to 90.',
      },
    })
  })

  it('uses a form-wide validation error as the message', async () => {
    stubFetch(async () =>
      Response.json(
        { non_field_errors: ['Something is off.'] },
        { status: 400 },
      ),
    )

    await expect(planTrip(TRIP)).rejects.toThrow('Something is off.')
  })

  it("rejects with the server's message on a provider failure", async () => {
    stubFetch(async () =>
      Response.json(
        { error: 'No truck route was found between these places.' },
        { status: 422 },
      ),
    )

    await expect(planTrip(TRIP)).rejects.toThrow(
      'No truck route was found between these places.',
    )
  })

  it('names the status when the server sends no message', async () => {
    stubFetch(async () => new Response('<html>oops</html>', { status: 500 }))

    await expect(planTrip(TRIP)).rejects.toThrow(
      'The server answered 500. Try again.',
    )
  })

  it('rejects a success that is not JSON', async () => {
    stubFetch(async () => new Response('<html>proxy page</html>'))

    await expect(planTrip(TRIP)).rejects.toThrow(
      "The server's answer couldn't be read. Try again.",
    )
  })

  it('explains when the server is unreachable', async () => {
    stubFetch(async () => {
      throw new TypeError('Failed to fetch')
    })

    await expect(planTrip(TRIP)).rejects.toThrow(
      "Can't reach the server. Check your connection and try again.",
    )
  })

  it('passes a cancellation through untouched', async () => {
    const abort = new DOMException('Aborted', 'AbortError')
    stubFetch(async () => {
      throw abort
    })

    await expect(planTrip(TRIP)).rejects.toBe(abort)
  })
})
