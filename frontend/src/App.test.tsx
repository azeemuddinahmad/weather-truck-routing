import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { TripPlan } from './api/types'
import { threeRoutes } from './test/plan'

// The map needs WebGL; this stand-in shows what App hands it.
vi.mock('./map/TripMap', () => ({
  default: ({
    plan,
    selected,
  }: {
    plan: TripPlan | null
    selected: number | null
  }) => (
    <div data-testid="map">
      {plan
        ? `${plan.routes.length} routes, route ${selected} selected`
        : 'empty'}
    </div>
  ),
}))

type Answer = (url: string, init?: RequestInit) => Promise<Response>

function stubApi(plan: Answer) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/health') return Response.json({ status: 'ok' })
    if (url === '/api/trips/plan') return plan(url, init)
    throw new Error(`unexpected request ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function planExample() {
  const examples = screen.getByRole('group', { name: 'Example trips' })
  fireEvent.click(
    within(examples).getByRole('button', { name: /Salt Lake City.*Cheyenne/ }),
  )
}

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
    const legend = screen.getByRole('list', { name: 'Checkpoint risk' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Low', 'Moderate', 'High', 'Severe', 'No Travel', 'Unknown'])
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
})
