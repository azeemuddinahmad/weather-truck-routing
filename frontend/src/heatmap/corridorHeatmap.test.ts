import { afterEach, describe, expect, it, vi } from 'vitest'
import { RISK_LEVELS, type RiskLevel, type RiskRules } from '../risk/rules'
import recordedRules from '../test/fixtures/risk-rules.json'
import {
  fakeOpenMeteo,
  openMeteoBody,
  requestedUrls,
  type FakeWeather,
} from '../test/openMeteo'
import {
  HEATMAP_HOURS,
  HEATMAP_UNAVAILABLE,
  loadCorridorHeatmap,
  type CorridorGrid,
  type CorridorHeatmap,
  type HeatmapRequest,
} from './corridorHeatmap'

const rules = recordedRules as RiskRules
const HOUR_MS = 3_600_000
const DEPARTURE = new Date('2026-12-17T08:20:00Z')
// The hour 08:00–09:00 holds the departure; Open-Meteo labels its totals by its end.
const FIRST_HOUR = Date.parse('2026-12-17T09:00:00Z')

function gridOf(count: number): CorridorGrid {
  const points = Array.from({ length: count }, (_, i): [number, number] => [
    Number((-105 + i * 0.1234).toFixed(4)),
    Number((39 + i * 0.01).toFixed(4)),
  ])
  return { spacing_mi: 20, points }
}

function request(overrides: Partial<HeatmapRequest> = {}): HeatmapRequest {
  return {
    grid: gridOf(2),
    departure: DEPARTURE,
    loadLb: 10_000,
    rules,
    ...overrides,
  }
}

// ready narrows a heatmap to its ready state, failing the test otherwise.
function ready(heatmap: CorridorHeatmap) {
  if (heatmap.status !== 'ready')
    throw new Error(`heatmap is ${heatmap.status}`)
  return heatmap
}

// levelsOf decodes one point's levels in a ready heatmap.
function levelsOf(heatmap: CorridorHeatmap, point = 0): RiskLevel[] {
  return Array.from(
    ready(heatmap).points[point].levels,
    (code) => RISK_LEVELS[code],
  )
}

function lowExcept(frames: Record<number, RiskLevel>): RiskLevel[] {
  return Array.from(
    { length: HEATMAP_HOURS },
    (_, frame) => frames[frame] ?? 'low',
  )
}

// hangingFetch never answers, and rejects with the abort reason once its signal aborts.
function hangingFetch() {
  return vi.fn<typeof fetch>(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        )
      }),
  )
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('loadCorridorHeatmap', () => {
  it('asks Open-Meteo for hours 0–48 from the departure hour, in mph and inches', async () => {
    const fetchMock = fakeOpenMeteo()
    vi.stubGlobal('fetch', fetchMock)

    await loadCorridorHeatmap(request())

    const [url] = requestedUrls(fetchMock)
    expect(`${url.origin}${url.pathname}`).toBe(
      'https://api.open-meteo.com/v1/forecast',
    )
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '39,39.01',
      longitude: '-105,-104.8766',
      hourly: 'wind_speed_10m,rain,showers,snowfall',
      wind_speed_unit: 'mph',
      precipitation_unit: 'inch',
      timeformat: 'unixtime',
      timezone: 'GMT',
      start_hour: '2026-12-17T09:00',
      end_hour: '2026-12-19T09:00',
    })
  })

  it('starts at the departure time itself when it is on the hour', async () => {
    const fetchMock = fakeOpenMeteo()
    vi.stubGlobal('fetch', fetchMock)

    const heatmap = await loadCorridorHeatmap(
      request({ departure: new Date('2026-12-17T08:00:00Z') }),
    )

    const [url] = requestedUrls(fetchMock)
    expect(url.searchParams.get('start_hour')).toBe('2026-12-17T08:00')
    expect(url.searchParams.get('end_hour')).toBe('2026-12-19T08:00')
    expect(heatmap).toMatchObject({
      status: 'ready',
      firstHour: FIRST_HOUR - HOUR_MS,
    })
  })

  it("maps frame k to Open-Meteo's hour ending at or after departure + k h", async () => {
    // Rain in the hour labelled 09:00 fell 08:00–09:00, which holds the 08:20 departure.
    const weather: FakeWeather = (_lat, _lon, hour) => {
      if (hour === FIRST_HOUR) return { rain: 0.3 }
      if (hour === FIRST_HOUR + 48 * HOUR_MS) return { rain: 0.6 }
      return {}
    }
    vi.stubGlobal('fetch', fakeOpenMeteo(weather))

    const heatmap = await loadCorridorHeatmap(request())

    expect(ready(heatmap).firstHour).toBe(FIRST_HOUR)
    expect(levelsOf(heatmap)).toEqual(lowExcept({ 0: 'high', 48: 'severe' }))
  })

  it('classifies every point and hour with the trip load', async () => {
    const [first, second] = gridOf(2).points
    const weather: FakeWeather = (lat, _lon, hour) => {
      const frame = (hour - FIRST_HOUR) / HOUR_MS
      if (lat === first[1] && frame === 3) return { wind_speed_10m: 38 }
      if (lat === second[1] && frame === 0) return { rain: 0.06, showers: 0.05 }
      if (lat === second[1] && frame === 5) return { snowfall: 3.5 }
      return {}
    }
    vi.stubGlobal('fetch', fakeOpenMeteo(weather))

    const heavy = await loadCorridorHeatmap(request({ loadLb: 42_000 }))
    const light = await loadCorridorHeatmap(request({ loadLb: 10_000 }))

    expect(levelsOf(heavy)).toEqual(lowExcept({ 3: 'severe' }))
    expect(levelsOf(light)).toEqual(lowExcept({ 3: 'high' }))
    expect(levelsOf(light, 1)).toEqual(
      lowExcept({ 0: 'moderate', 5: 'no_travel' }),
    )
  })

  it('returns a compact array of 49 levels per grid point, in grid order', async () => {
    vi.stubGlobal('fetch', fakeOpenMeteo())
    const grid = gridOf(3)

    const heatmap = await loadCorridorHeatmap(request({ grid }))

    const { points } = ready(heatmap)
    expect(points.map(({ lon, lat }) => [lon, lat])).toEqual(grid.points)
    for (const point of points) {
      expect(point.levels).toBeInstanceOf(Uint8Array)
      expect(point.levels).toHaveLength(49)
    }
  })

  it('marks an hour Unknown when a reading is missing or the hour is absent', async () => {
    const weather: FakeWeather = (_lat, _lon, hour) => {
      const frame = (hour - FIRST_HOUR) / HOUR_MS
      if (frame === 1) return { wind_speed_10m: null }
      if (frame === 2) return { showers: null }
      return {}
    }
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const body = openMeteoBody(new URL(String(input)), weather) as {
        hourly: Record<string, unknown[]>
      }[]
      for (const location of body) {
        for (const values of Object.values(location.hourly)) values.pop()
      }
      return Response.json(body)
    })
    vi.stubGlobal('fetch', fetchMock)

    const heatmap = await loadCorridorHeatmap(request())

    expect(levelsOf(heatmap)).toEqual(
      lowExcept({ 1: 'unknown', 2: 'unknown', 48: 'unknown' }),
    )
  })

  it('batches the grid into requests of at most 50 points', async () => {
    const fetchMock = fakeOpenMeteo()
    vi.stubGlobal('fetch', fetchMock)
    const grid = gridOf(120)

    const heatmap = await loadCorridorHeatmap(request({ grid }))

    const sizes = requestedUrls(fetchMock).map(
      (url) => url.searchParams.get('latitude')!.split(',').length,
    )
    expect(sizes).toEqual([50, 50, 20])
    expect(ready(heatmap).points).toHaveLength(120)
  })

  it('reads a batch of one location, which Open-Meteo answers with an object', async () => {
    const fetchMock = fakeOpenMeteo((lat) =>
      lat === gridOf(51).points[50][1] ? { snowfall: 1 } : {},
    )
    vi.stubGlobal('fetch', fetchMock)

    const heatmap = await loadCorridorHeatmap(request({ grid: gridOf(51) }))

    expect(levelsOf(heatmap, 50)).toEqual(Array(HEATMAP_HOURS).fill('high'))
    expect(levelsOf(heatmap, 49)).toEqual(lowExcept({}))
  })

  it('needs no request for an empty grid', async () => {
    const fetchMock = fakeOpenMeteo()
    vi.stubGlobal('fetch', fetchMock)

    const heatmap = await loadCorridorHeatmap(
      request({ grid: { spacing_mi: 20, points: [] } }),
    )

    expect(heatmap).toEqual({
      status: 'ready',
      firstHour: FIRST_HOUR,
      points: [],
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('is temporarily unavailable when Open-Meteo refuses with a 429', async () => {
    const refusal = {
      error: true,
      reason:
        'Minutely API request limit exceeded. Please try again in one minute.',
    }
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => Response.json(refusal, { status: 429 })),
    )

    await expect(loadCorridorHeatmap(request())).resolves.toEqual({
      status: 'unavailable',
      reason: 'refused',
    })
    expect(HEATMAP_UNAVAILABLE).toBe('Heatmap temporarily unavailable')
  })

  it('is unavailable when any one batch is refused', async () => {
    const fetchMock = fakeOpenMeteo()
    fetchMock.mockImplementationOnce(async () =>
      Response.json({ error: true }, { status: 429 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const heatmap = await loadCorridorHeatmap(request({ grid: gridOf(120) }))

    expect(heatmap).toMatchObject({ status: 'unavailable', reason: 'refused' })
  })

  it.each([
    [
      'a server error',
      async () =>
        Response.json({ error: true, reason: 'boom' }, { status: 500 }),
    ],
    [
      'a network error',
      async () => Promise.reject(new TypeError('Failed to fetch')),
    ],
    [
      'a timeout',
      async () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
    ],
    [
      'a body that is not JSON',
      async () => new Response('<html>oops</html>', { status: 200 }),
    ],
    ['too few locations', async () => Response.json([])],
    ['a location without hourly data', async () => Response.json([{}, {}])],
  ])(
    'is temporarily unavailable after %s',
    async (_name, reply: () => Promise<Response>) => {
      vi.stubGlobal('fetch', vi.fn<typeof fetch>(reply))

      await expect(loadCorridorHeatmap(request())).resolves.toEqual({
        status: 'unavailable',
        reason: 'failed',
      })
    },
  )

  it('gives up on a request after 10 s, even with a caller signal', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', hangingFetch())
    const settled = vi.fn()

    loadCorridorHeatmap(request({ signal: new AbortController().signal })).then(
      settled,
    )
    await vi.advanceTimersByTimeAsync(9_999)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(settled).toHaveBeenCalledWith({
      status: 'unavailable',
      reason: 'failed',
    })
  })

  it("rejects with the caller's AbortError when the caller cancels", async () => {
    const controller = new AbortController()
    vi.stubGlobal('fetch', hangingFetch())

    const result = loadCorridorHeatmap(request({ signal: controller.signal }))
    controller.abort()

    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  })
})
