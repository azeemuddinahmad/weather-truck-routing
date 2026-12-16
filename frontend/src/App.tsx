import { lazy, Suspense, useEffect, useState } from 'react'
import { warmUp } from './api/client'
import type { TripPlan } from './api/types'
import { ForecastBar } from './forecast/ForecastBar'
import { usePlanClock } from './forecast/usePlanClock'
import { useCorridorHeatmap } from './heatmap/useCorridorHeatmap'
import { RiskLegend } from './map/RiskLegend'
import { RoutePanel } from './panel/RoutePanel'
import { TripForm } from './trip/TripForm'
import { useTripPlan } from './trip/useTripPlan'

// MapLibre is most of the bundle, so the form can render before it loads.
const TripMap = lazy(() => import('./map/TripMap'))

// App lays out the trip sheet beside the map and keeps the selected route in step.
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
        <header className="masthead">
          <div className="sign">
            <h1>Weather-aware truck routing</h1>
          </div>
          <p className="masthead__lede">
            Compare up to 3 truck routes by the wind, rain and snow forecast for
            the hour you reach each stretch of road.
          </p>
        </header>
        <TripForm
          onPlan={plan}
          busy={state.status === 'loading'}
          serverErrors={
            state.status === 'failed' ? state.error.fieldErrors : undefined
          }
        />
        <div className="sheet__results">
          <RoutePanel state={state} selected={selected} onSelect={select} />
        </div>
      </section>
      <section className="map-pane" aria-label="Route map">
        <div className="map-pane__map">
          <Suspense fallback={<div className="map-pane__placeholder" />}>
            <TripMap
              plan={current}
              selected={selected}
              onSelectRoute={select}
              heatmap={heatmap}
              clock={clock}
            />
          </Suspense>
          {current && <RiskLegend />}
        </div>
        {clock && heatmap && <ForecastBar clock={clock} heatmap={heatmap} />}
      </section>
    </main>
  )
}

export default App
