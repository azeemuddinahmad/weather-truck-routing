import type { PlannedRoute, TripPlan } from '../api/types'
import { formatClock, formatPounds } from '../format'
import type { PlanState } from '../trip/useTripPlan'
import { RouteCard } from './RouteCard'

interface RoutePanelProps {
  state: PlanState
  selected: number | null // the selected route's index in the plan
  onSelect: (index: number) => void
}

const PLANNING = 'Finding truck routes and checking the weather along each one…'
// ROUTES_HEADING_ID is the routes heading's id; skip links focus it.
export const ROUTES_HEADING_ID = 'routes-heading'

// RoutePanel compares the planned routes, or shows where planning stands.
export function RoutePanel(props: RoutePanelProps) {
  return (
    <>
      {/* Always in the page: screen readers skip live regions that arrive with their text. */}
      <p role="status" className="visually-hidden">
        {announcement(props.state)}
      </p>
      <PanelBody {...props} />
    </>
  )
}

function announcement(state: PlanState): string {
  if (state.status === 'loading') return PLANNING
  if (state.status !== 'ready') return '' // a failure is announced by its alert
  const count = state.plan.routes.length
  const rank = state.plan.recommendation.order.indexOf(
    state.plan.recommendation.route_index,
  )
  return `${count} ${count === 1 ? 'route' : 'routes'} found. Route ${rank + 1} is recommended.`
}

function PanelBody({ state, selected, onSelect }: RoutePanelProps) {
  switch (state.status) {
    case 'idle':
      return (
        <p className="route-panel__intro">
          Pick an origin and destination, or try an example trip. Each route is
          checked for wind, rain and snow at the hour the truck gets there.
        </p>
      )
    case 'loading':
      return (
        <div className="route-panel__loading" aria-hidden="true">
          <span className="progress" />
          {PLANNING}
        </div>
      )
    case 'failed':
      return (
        <div role="alert" className="route-panel__error">
          <p className="route-panel__error-title">
            This trip couldn't be planned
          </p>
          <p>{state.error.message}</p>
        </div>
      )
    case 'ready':
      return (
        <PlannedRoutes
          plan={state.plan}
          selected={selected}
          onSelect={onSelect}
        />
      )
  }
}

function PlannedRoutes({
  plan,
  selected,
  onSelect,
}: {
  plan: TripPlan
  selected: number | null
  onSelect: (index: number) => void
}) {
  const { recommendation, request, routes } = plan
  const byIndex = new Map(routes.map((route) => [route.index, route]))
  const count = routes.length

  return (
    <section className="route-panel" aria-labelledby={ROUTES_HEADING_ID}>
      <h2 id={ROUTES_HEADING_ID} tabIndex={-1}>
        {count} {count === 1 ? 'route' : 'routes'}
      </h2>
      <p className="route-panel__trip">
        {request.origin.label} to {request.destination.label}, leaving{' '}
        {formatClock(request.departure, { zone: true })} with{' '}
        {formatPounds(request.load_lb)}
      </p>
      {plan.notices.map((notice) => (
        <p key={notice} className="callout callout--notice">
          {notice}
        </p>
      ))}
      {recommendation.incomplete_weather && (
        <p className="callout callout--warning">
          Weather is missing on every route, so the recommendation only weighs
          the miles that could be checked. Plan again shortly for a full check.
        </p>
      )}
      {routes.every(allLow) && (
        <p className="callout callout--notice">
          Calm forecast: every checkpoint is Low at the truck's ETA
          {count > 1 ? ', so routes are ranked by trip time.' : '.'}
        </p>
      )}
      <ol className="route-list" aria-label="Routes, safest first">
        {recommendation.order.map((index, i) => {
          const route = byIndex.get(index)
          if (!route) return null
          return (
            <RouteCard
              key={index}
              route={route}
              rank={i + 1}
              reason={
                index === recommendation.route_index
                  ? recommendation.reason
                  : null
              }
              selected={index === selected}
              onSelect={() => onSelect(index)}
            />
          )
        })}
      </ol>
    </section>
  )
}

// allLow is whether every checked mile of a route is Low; Unknown miles count against it.
function allLow(route: PlannedRoute): boolean {
  return route.segments.every((segment) => segment.level === 'low')
}
