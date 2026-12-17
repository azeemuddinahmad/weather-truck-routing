import { lazy, Suspense, useEffect, useState } from 'react'
import { warmUp } from './api/client'
import type { TripPlan } from './api/types'
import { ForecastBar, SLIDER_ID } from './forecast/ForecastBar'
import { usePlanClock } from './forecast/usePlanClock'
import { useCorridorHeatmap } from './heatmap/useCorridorHeatmap'
import { ROUTES_HEADING_ID, RoutePanel } from './panel/RoutePanel'
import { TripForm } from './trip/TripForm'
import { useTripPlan } from './trip/useTripPlan'

// MapLibre is most of the bundle, so the form can render before it loads.
const TripMap = lazy(() => import('./map/TripMap'))

// App floats the trip sheet and forecast dock over the map and keeps the selected route in step.
// The forecast slider drives the map through the plan's clock, never through App's state.
function App() {
  const [state, plan] = useTripPlan()
  // A choice holds for the plan it was made on; a new plan starts at its recommendation.
  const [choice, setChoice] = useState<{
    plan: TripPlan
    route: number
  } | null>(null)

  useEffect(warmUp, [])

  const current = state.status === 'ready' ? state.plan : null
  const heatmap = useCorridorHeatmap(current)
  const clock = usePlanClock(current)
  const selected =
    current === null
      ? null
      : choice?.plan === current
        ? choice.route
        : current.recommendation.route_index

  function select(route: number) {
    if (current) setChoice({ plan: current, route })
  }

  return (
    <main className="app">
      <section className="sheet" aria-label="Trip planner">
        {clock && (
          <nav className="skip-links" aria-label="Skip links">
            <a className="skip-link" href={`#${ROUTES_HEADING_ID}`}>
              Skip to routes
            </a>
            <a className="skip-link" href={`#${SLIDER_ID}`}>
              Skip to forecast time
            </a>
          </nav>
        )}
        <div className="panel">
          <header className="masthead">
            <h1 className="masthead__title">Weather-aware truck routing</h1>
            <p className="masthead__lede">
              Compare up to 3 truck routes by the wind, rain and snow forecast
              for the hour you reach each stretch of road.
            </p>
          </header>
          <TripForm
            onPlan={plan}
            busy={state.status === 'loading'}
            serverErrors={
              state.status === 'failed' ? state.error.fieldErrors : undefined
            }
            replanOnInterval={
              state.status === 'ready' || state.status === 'loading'
            }
          />
        </div>
        <div className="panel sheet__results">
          <RoutePanel state={state} selected={selected} onSelect={select} />
        </div>
      </section>
      {/* Before the map's many controls, so the keyboard reaches it early; CSS docks it under the map. */}
      {clock && heatmap && (
        <div className="forecast-dock">
          <ForecastBar clock={clock} heatmap={heatmap} />
        </div>
      )}
      <section className="map-pane" aria-label="Route map">
        <Suspense fallback={<div className="map-pane__placeholder" />}>
          <TripMap
            plan={current}
            selected={selected}
            onSelectRoute={select}
            heatmap={heatmap}
            clock={clock}
          />
        </Suspense>
      </section>
    </main>
  )
}

export default App
