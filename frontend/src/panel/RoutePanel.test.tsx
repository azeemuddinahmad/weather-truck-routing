import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { TripPlan } from '../api/types'
import { planOf, routeOf, threeRoutes } from '../test/plan'
import type { PlanState } from '../trip/useTripPlan'
import { RoutePanel } from './RoutePanel'

// Vitest runs with TZ=UTC, so local times below are UTC.
function renderPanel(state: PlanState, selected: number | null = null) {
  const onSelect = vi.fn()
  render(<RoutePanel state={state} selected={selected} onSelect={onSelect} />)
  return onSelect
}

function ready(plan: TripPlan): PlanState {
  return { status: 'ready', plan }
}

function card(name: string) {
  return screen
    .getByRole('button', { name: new RegExp(`^${name}\\b`) })
    .closest('li') as HTMLElement
}

// stat reads the value a card shows for `term`.
function stat(scope: HTMLElement, term: string) {
  return within(scope).getByText(term, { selector: 'dt' }).nextElementSibling
    ?.textContent
}

describe('RoutePanel', () => {
  it('invites a first trip before any plan', () => {
    renderPanel({ status: 'idle' })

    expect(screen.getByText(/try an example trip/)).toBeInTheDocument()
  })

  it('shows progress while planning', () => {
    renderPanel({ status: 'loading', trip: threeRoutes().request })

    expect(screen.getByRole('status')).toHaveTextContent(
      'Finding truck routes and checking the weather along each',
    )
  })

  it('announces the outcome in a status region that stays in place', () => {
    const onSelect = vi.fn()
    const { rerender } = render(
      <RoutePanel
        state={{ status: 'loading', trip: threeRoutes().request }}
        selected={null}
        onSelect={onSelect}
      />,
    )
    const status = screen.getByRole('status')

    rerender(
      <RoutePanel
        state={{ status: 'ready', plan: threeRoutes() }}
        selected={1}
        onSelect={onSelect}
      />,
    )

    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('3 routes found. Route 1 is recommended.')
  })

  it('shows why planning failed', () => {
    renderPanel({
      status: 'failed',
      error: new ApiError('No truck route was found between these places.'),
    })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No truck route was found between these places.',
    )
  })

  it('lists the routes safest first, with the recommendation and its reason', () => {
    renderPanel(ready(threeRoutes()), 1)

    const list = screen.getByRole('list', { name: 'Routes, safest first' })
    const names = within(list)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
    expect(names).toEqual(['Route 1, recommended', 'Route 2', 'Route 3'])
    expect(within(card('Route 1')).getByText('Recommended')).toBeInTheDocument()
    expect(
      within(card('Route 1')).getByText('Fewest Severe miles: 0 mi vs 25 mi'),
    ).toBeInTheDocument()
    expect(within(card('Route 2')).queryByText('Recommended')).toBeNull()
  })

  it('shows distance, driving and total time, and arrival', () => {
    renderPanel(ready(threeRoutes()), 1)

    const recommended = card('Route 1')
    expect(stat(recommended, 'Distance')).toBe('125 mi')
    expect(stat(recommended, 'Driving')).toBe('2 h 30 min')
    expect(stat(recommended, 'Total')).toBe('3 h 0 min')
    expect(stat(recommended, 'Arrives')).toBe('Thu 6:00 PM')
  })

  it('shows miles per level, the average risk and a risk strip', () => {
    renderPanel(ready(threeRoutes()), 1)

    const riskiest = within(card('Route 3'))
    const levels = riskiest.getByRole('list', { name: 'Miles by risk level' })
    expect(
      within(levels)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Low25 mi',
      'Moderate25 mi',
      'High0 mi',
      'Severe50 mi',
      'No Travel0 mi',
    ])
    expect(stat(card('Route 3'), 'Average risk')).toBe('0.50 of 4')
    expect(
      riskiest.getByRole('img', {
        name: 'Risk by mile: Low from mile 0 to 25, Severe from mile 25 to 75, Moderate from mile 75 to 100',
      }),
    ).toBeInTheDocument()
  })

  it('selects a route when its card is chosen', () => {
    const onSelect = renderPanel(ready(threeRoutes()), 1)

    expect(
      screen.getByRole('button', { name: 'Route 1, recommended' }),
    ).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Route 3' }))

    expect(onSelect).toHaveBeenCalledWith(0)
  })

  it('passes on notices, such as finding fewer than 3 routes', () => {
    const notice = 'Only 1 distinct truck route found between these places.'
    renderPanel(
      ready(
        planOf([routeOf(0, { levels: ['low', 'low'] })], {
          notices: [notice],
          reason: 'Only one route found',
        }),
      ),
      0,
    )

    expect(screen.getByRole('heading', { name: '1 route' })).toBeInTheDocument()
    expect(screen.getByText(notice)).toBeInTheDocument()
  })

  describe('calm-forecast note', () => {
    const CALM = /^Calm forecast: every checkpoint is Low at the truck's ETA/

    it('says routes are ranked by trip time when every checked mile is Low', () => {
      renderPanel(
        ready(
          planOf([
            routeOf(0, { levels: ['low', 'low', 'low'] }),
            routeOf(1, { levels: ['low', 'low'] }),
          ]),
        ),
      )

      expect(screen.getByText(CALM)).toHaveTextContent(
        "Calm forecast: every checkpoint is Low at the truck's ETA, so routes are ranked by trip time.",
      )
    })

    it('drops the ranking for a lone route', () => {
      renderPanel(ready(planOf([routeOf(0, { levels: ['low', 'low'] })])))

      expect(screen.getByText(CALM)).toHaveTextContent(
        /^Calm forecast: every checkpoint is Low at the truck's ETA\.$/,
      )
    })

    it('stays hidden when any route has a mile above Low', () => {
      renderPanel(
        ready(
          planOf([
            routeOf(0, { levels: ['low', 'low', 'low'] }),
            routeOf(1, { levels: ['low', 'moderate'] }),
          ]),
        ),
      )

      expect(screen.queryByText(CALM)).not.toBeInTheDocument()
    })

    it('stays hidden when any route has Unknown miles', () => {
      renderPanel(
        ready(
          planOf([
            routeOf(0, { levels: ['low', 'low', 'low'] }),
            routeOf(1, { levels: ['low', 'unknown'] }),
          ]),
        ),
      )

      expect(screen.queryByText(CALM)).not.toBeInTheDocument()
    })
  })

  it('counts Unknown miles apart and warns when every route has some', () => {
    const route = routeOf(0, {
      levels: ['low', 'unknown', 'unknown', 'low', 'low'],
    })
    route.score.average_risk = null
    renderPanel(
      ready(
        planOf([route], {
          incomplete_weather: true,
          reason:
            'Only one route found; incomplete weather: every route has Unknown miles',
        }),
      ),
      0,
    )

    const only = card('Route 1')
    expect(stat(only, 'Unknown weather')).toBe('75 mi')
    expect(stat(only, 'Average risk')).toBe('No checked miles')
    expect(
      screen.getByText(/Weather is missing on every route/),
    ).toBeInTheDocument()
  })
})
