import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TripPlan } from '../api/types'
import recordedRules from '../test/fixtures/risk-rules.json'
import { openMeteoBody } from '../test/openMeteo'
import { planOf, routeOf } from '../test/plan'
import { useCorridorHeatmap } from './useCorridorHeatmap'

const OPEN_METEO = 'https://api.open-meteo.com/'

function planWithGrid(points: [number, number][]): TripPlan {
  const plan = planOf([routeOf(0, { levels: ['low', 'low'] })])
  plan.corridor_grid = { spacing_mi: 20, points }
  return plan
}

interface Answers {
  rules?: () => Response
  weather?: (url: URL) => Response | Promise<Response>
}

// stubFetch answers the risk rules and Open-Meteo, and fails anything else.
function stubFetch({
  rules = () => Response.json(recordedRules),
  weather = (url) => Response.json(openMeteoBody(url)),
}: Answers = {}) {
  const fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    if (url === '/api/risk-rules') return rules()
    if (url.startsWith(OPEN_METEO)) return weather(new URL(url))
    throw new Error(`unexpected request ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function callsTo(fetchMock: ReturnType<typeof stubFetch>, prefix: string) {
  return fetchMock.mock.calls.filter(([input]) =>
    String(input).startsWith(prefix),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCorridorHeatmap', () => {
  it('has nothing to show without a plan', () => {
    const fetchMock = stubFetch()
    const { result } = renderHook(() => useCorridorHeatmap(null))

    expect(result.current).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("loads the plan's corridor forecast with its load and departure", async () => {
    const fetchMock = stubFetch()
    const plan = planWithGrid([
      [-111.9, 40.76],
      [-111.5, 40.76],
    ])
    const { result } = renderHook(() => useCorridorHeatmap(plan))

    expect(result.current).toEqual({ status: 'loading' })
    await waitFor(() => expect(result.current?.status).toBe('ready'))

    expect(result.current).toMatchObject({
      status: 'ready',
      firstHour: Date.parse(plan.request.departure),
      points: [
        { lon: -111.9, lat: 40.76 },
        { lon: -111.5, lat: 40.76 },
      ],
    })
    const [[url]] = callsTo(fetchMock, OPEN_METEO)
    expect(new URL(String(url)).searchParams.get('start_hour')).toBe(
      '2026-12-17T15:00',
    )
  })

  it('fetches once per plan and the risk rules once', async () => {
    const fetchMock = stubFetch()
    const first = planWithGrid([[-111.9, 40.76]])
    const { result, rerender } = renderHook(
      ({ plan }) => useCorridorHeatmap(plan),
      { initialProps: { plan: first } },
    )
    await waitFor(() => expect(result.current?.status).toBe('ready'))

    rerender({ plan: first })
    const second = planWithGrid([[-104.8, 41.14]])
    rerender({ plan: second })
    expect(result.current).toEqual({ status: 'loading' })
    await waitFor(() => expect(result.current?.status).toBe('ready'))

    expect(callsTo(fetchMock, OPEN_METEO)).toHaveLength(2)
    expect(callsTo(fetchMock, '/api/risk-rules')).toHaveLength(1)
  })

  it('is unavailable when Open-Meteo refuses', async () => {
    stubFetch({ weather: () => new Response('', { status: 429 }) })
    const plan = planWithGrid([[-111.9, 40.76]])
    const { result } = renderHook(() => useCorridorHeatmap(plan))

    await waitFor(() =>
      expect(result.current).toEqual({
        status: 'unavailable',
        reason: 'refused',
      }),
    )
  })

  it('is unavailable when the risk rules fail, and asks again for the next plan', async () => {
    let rulesUp = false
    const fetchMock = stubFetch({
      rules: () =>
        rulesUp
          ? Response.json(recordedRules)
          : new Response('', { status: 503 }),
    })
    const { result, rerender } = renderHook(
      ({ plan }) => useCorridorHeatmap(plan),
      { initialProps: { plan: planWithGrid([[-111.9, 40.76]]) } },
    )
    await waitFor(() =>
      expect(result.current).toEqual({
        status: 'unavailable',
        reason: 'failed',
      }),
    )
    expect(callsTo(fetchMock, OPEN_METEO)).toHaveLength(0)

    rulesUp = true
    rerender({ plan: planWithGrid([[-104.8, 41.14]]) })

    await waitFor(() => expect(result.current?.status).toBe('ready'))
    expect(callsTo(fetchMock, '/api/risk-rules')).toHaveLength(2)
  })

  it('drops the forecast of a plan replaced while it loads', async () => {
    // The first plan's forecast only answers after the second plan has replaced it.
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    stubFetch({
      weather: async (url) => {
        if (url.searchParams.get('longitude') === '-111.9') await held
        return Response.json(openMeteoBody(url))
      },
    })
    const { result, rerender } = renderHook(
      ({ plan }) => useCorridorHeatmap(plan),
      { initialProps: { plan: planWithGrid([[-111.9, 40.76]]) } },
    )

    rerender({ plan: planWithGrid([[-104.8, 41.14]]) })
    await waitFor(() => expect(result.current?.status).toBe('ready'))
    release()
    await held

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(result.current).toMatchObject({
      points: [{ lon: -104.8, lat: 41.14 }],
    })
  })

  it('keeps the risk rules when a plan is replaced while its forecast loads', async () => {
    // The first plan's forecast never answers; replacing the plan aborts it.
    const fetchMock = stubFetch()
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/risk-rules') return Response.json(recordedRules)
      if (new URL(url).searchParams.get('longitude') === '-111.9') {
        return new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason),
          ),
        )
      }
      return Response.json(openMeteoBody(new URL(url)))
    })
    const { result, rerender } = renderHook(
      ({ plan }) => useCorridorHeatmap(plan),
      { initialProps: { plan: planWithGrid([[-111.9, 40.76]]) } },
    )
    await waitFor(() => expect(callsTo(fetchMock, OPEN_METEO)).toHaveLength(1))

    rerender({ plan: planWithGrid([[-104.8, 41.14]]) })
    await waitFor(() => expect(result.current?.status).toBe('ready'))
    rerender({ plan: planWithGrid([[-105.5, 40.5]]) })
    await waitFor(() =>
      expect(result.current).toMatchObject({ points: [{ lon: -105.5 }] }),
    )

    expect(callsTo(fetchMock, '/api/risk-rules')).toHaveLength(1)
  })
})
