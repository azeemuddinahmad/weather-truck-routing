import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { TripPlan } from './api/types'
import type { ForecastClock } from './forecast/clock'
import type { HeatmapState } from './heatmap/useCorridorHeatmap'
import recordedRules from './test/fixtures/risk-rules.json'
import { openMeteoBody } from './test/openMeteo'
import { stubAnimationFrames } from './test/animationFrames'
import { planOf, routeOf, threeRoutes } from './test/plan'

// The map needs WebGL; this stand-in shows what App hands it and counts its renders.
const seen = vi.hoisted(() => ({
  renders: 0,
  clock: null as ForecastClock | null,
  heatmap: null as HeatmapState | null,
}))

vi.mock('./map/TripMap', () => ({
  default: ({
    plan,
    selected,
    clock,
    heatmap,
  }: {
    plan: TripPlan | null
    selected: number | null
    clock: ForecastClock | null
    heatmap: HeatmapState | null
  }) => {
    seen.renders++
    seen.clock = clock
    seen.heatmap = heatmap
    return (
      <div data-testid="map">
        {plan
          ? `${plan.routes.length} routes, route ${selected} selected`
          : 'empty'}
      </div>
    )
  },
}))

type Answer = (url: string, init?: RequestInit) => Promise<Response>

function stubApi(plan: Answer) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/health') return Response.json({ status: 'ok' })
    if (url === '/api/trips/plan') return plan(url, init)
    if (url === '/api/risk-rules') return Response.json(recordedRules)
    if (url.startsWith('https://api.open-meteo.com/'))
      return Response.json(openMeteoBody(new URL(url)))
    throw new Error(`unexpected request ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

let runFrame: () => void

function planExample() {
  const examples = screen.getByRole('group', { name: 'Example trips' })
  fireEvent.click(
    within(examples).getByRole('button', { name: /Salt Lake City.*Cheyenne/ }),
  )
}

beforeEach(() => {
  seen.renders = 0
  seen.clock = null
  seen.heatmap = null
  ;({ runFrame } = stubAnimationFrames())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('shows the app title', () => {
    stubApi(async () => Response.json(threeRoutes()))
    render(<App />)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Weather-aware truck routing',
      }),
    ).toBeInTheDocument()
  })

  it('warms up the API as the page loads', () => {
    const fetchMock = stubApi(async () => Response.json(threeRoutes()))
    render(<App />)

    expect(fetchMock).toHaveBeenCalledWith('/api/health')
  })

  it('plans a trip and shows its routes with the recommended one selected', async () => {
    const fetchMock = stubApi(async () => Response.json(threeRoutes()))
    render(<App />)

    planExample()

    expect(
      await screen.findByRole('heading', { name: '3 routes' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Route 1, recommended' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByTestId('map')).toHaveTextContent(
      '3 routes, route 1 selected',
    )
    const [, init] = fetchMock.mock.calls.find(
      ([url]) => url === '/api/trips/plan',
    )!
    expect(JSON.parse(init!.body as string)).toMatchObject({
      origin: { label: 'Salt Lake City, UT' },
      destination: { label: 'Cheyenne, WY' },
      load_lb: 42_000,
      interval_mi: 25,
    })
  })

  it('highlights the route picked in the panel on the map', async () => {
    stubApi(async () => Response.json(threeRoutes()))
    render(<App />)

    planExample()
    fireEvent.click(await screen.findByRole('button', { name: 'Route 3' }))

    expect(screen.getByTestId('map')).toHaveTextContent('route 0 selected')
    expect(screen.getByRole('button', { name: 'Route 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it("shows the API's message when planning fails", async () => {
    stubApi(async () =>
      Response.json(
        {
          error:
            'TomTom is busy or its free quota is used up; try again later.',
        },
        { status: 503 },
      ),
    )
    render(<App />)

    planExample()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'TomTom is busy or its free quota is used up; try again later.',
    )
    expect(screen.getByTestId('map')).toHaveTextContent('empty')
  })

  it("puts the API's validation errors on their fields", async () => {
    stubApi(async () =>
      Response.json(
        { departure: ['Departure must be within 7 days.'] },
        { status: 400 },
      ),
    )
    render(<App />)

    planExample()

    expect(
      await screen.findByText('Departure must be within 7 days.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Departure')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('loads the corridor heatmap after the routes and keys its shading', async () => {
    const fetchMock = stubApi(async () => Response.json(threeRoutes()))
    render(<App />)

    planExample()
    await screen.findByRole('heading', { name: '3 routes' })

    expect(
      await screen.findByRole('img', { name: /^Corridor weather/ }),
    ).toBeInTheDocument()
    expect(seen.heatmap?.status).toBe('ready')
    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls.indexOf('/api/trips/plan')).toBeLessThan(
      urls.findIndex((url) => url.startsWith('https://api.open-meteo.com/')),
    )
  })

  it('moves the map clock with the slider without re-rendering the map', async () => {
    stubApi(async () => Response.json(threeRoutes()))
    render(<App />)
    planExample()
    await screen.findByRole('img', { name: /^Corridor weather/ })
    const renders = seen.renders
    const slider = screen.getByRole('slider', { name: 'Weather and trucks at' })

    for (const minutes of [60, 120, 180, 240]) {
      fireEvent.input(slider, { target: { value: String(minutes) } })
      runFrame()
    }

    expect(seen.clock?.minutes()).toBe(240)
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      'Thu 7:00 PM UTC, 4 h after departure',
    )
    expect(seen.renders).toBe(renders)
  })

  it('starts each new plan at departure', async () => {
    stubApi(async () => Response.json(threeRoutes()))
    render(<App />)
    planExample()
    await screen.findByRole('heading', { name: '3 routes' })
    const slider = screen.getByRole<HTMLInputElement>('slider', {
      name: 'Weather and trucks at',
    })
    fireEvent.input(slider, { target: { value: '300' } })
    runFrame()
    const first = seen.clock

    planExample()
    await screen.findByRole('heading', { name: '3 routes' })

    expect(seen.clock).not.toBe(first)
    expect(seen.clock?.minutes()).toBe(0)
    expect(
      screen.getByRole<HTMLInputElement>('slider', {
        name: 'Weather and trucks at',
      }).value,
    ).toBe('0')
  })

  it('puts the forecast slider before the map, so the keyboard reaches it first', async () => {
    stubApi(async () => Response.json(threeRoutes()))
    render(<App />)
    planExample()
    const slider = await screen.findByRole('slider', {
      name: 'Weather and trucks at',
    })

    const map = screen.getByRole('region', { name: 'Route map' })
    expect(
      slider.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    const card = screen.getByRole('button', { name: 'Route 1, recommended' })
    expect(
      card.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  describe('interval change', () => {
    function planBodies(fetchMock: ReturnType<typeof stubApi>) {
      return fetchMock.mock.calls
        .filter(([url]) => url === '/api/trips/plan')
        .map(([, init]) => JSON.parse(init!.body as string))
    }

    it('re-plans a shown trip with the usual loading state', async () => {
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      let calls = 0
      const fetchMock = stubApi(async () => {
        if (calls++ > 0) await held
        return Response.json(threeRoutes())
      })
      render(<App />)
      planExample()
      await screen.findByRole('heading', { name: '3 routes' })

      fireEvent.click(screen.getByRole('radio', { name: '10 mi' }))

      expect(
        await screen.findByRole('button', { name: 'Planning…' }),
      ).toBeDisabled()
      expect(
        screen.getByText(/Finding truck routes and checking the weather/, {
          selector: 'p',
        }),
      ).toBeInTheDocument()
      const [first, second] = planBodies(fetchMock)
      expect(second).toEqual({ ...first, interval_mi: 10 })
      release()
      expect(
        await screen.findByRole('heading', { name: '3 routes' }),
      ).toBeInTheDocument()
    })

    it('never lets an older answer replace a newer plan', async () => {
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      const answers = [
        async () => threeRoutes(),
        async () => {
          await held
          return planOf([routeOf(0, { levels: ['low', 'low'] })])
        },
        async () =>
          planOf([
            routeOf(0, { levels: ['low', 'low'] }),
            routeOf(1, { levels: ['low', 'moderate'] }),
          ]),
      ]
      let calls = 0
      stubApi(async () => Response.json(await answers[calls++]()))
      render(<App />)
      planExample()
      await screen.findByRole('heading', { name: '3 routes' })

      fireEvent.click(screen.getByRole('radio', { name: '10 mi' }))
      fireEvent.click(screen.getByRole('radio', { name: '50 mi' }))
      await screen.findByRole('heading', { name: '2 routes' })
      release()
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(screen.getByRole('heading', { name: '2 routes' })).toBeVisible()
      expect(screen.getByRole('radio', { name: '50 mi' })).toBeChecked()
    })

    it('sends nothing before a trip is planned', () => {
      const fetchMock = stubApi(async () => Response.json(threeRoutes()))
      render(<App />)

      fireEvent.click(screen.getByRole('radio', { name: '10 mi' }))

      expect(planBodies(fetchMock)).toEqual([])
    })
  })

  it('offers skip links to the routes and the forecast slider once planned', async () => {
    stubApi(async () => Response.json(threeRoutes()))
    render(<App />)
    expect(
      screen.queryByRole('link', { name: 'Skip to routes' }),
    ).not.toBeInTheDocument()

    planExample()
    await screen.findByRole('slider', { name: 'Weather and trucks at' })

    const toRoutes = screen.getByRole('link', { name: 'Skip to routes' })
    const toSlider = screen.getByRole('link', { name: 'Skip to forecast time' })
    const routes = screen.getByRole('heading', { name: '3 routes' })
    expect(toRoutes).toHaveAttribute('href', `#${routes.id}`)
    expect(routes).toHaveAttribute('tabindex', '-1')
    expect(toSlider).toHaveAttribute(
      'href',
      `#${screen.getByRole('slider', { name: 'Weather and trucks at' }).id}`,
    )
    const [first] = document.querySelectorAll('a, button, input')
    expect(first).toBe(toRoutes)
  })
})
