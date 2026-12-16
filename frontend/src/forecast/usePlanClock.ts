// Each plan gets its own slider clock, so a new plan starts at its departure.
import { useState } from 'react'
import type { TripPlan } from '../api/types'
import { createForecastClock, type ForecastClock } from './clock'

// usePlanClock is the current plan's clock, created when the plan arrives.
export function usePlanClock(plan: TripPlan | null): ForecastClock | null {
  const [current, setCurrent] = useState<{
    plan: TripPlan
    clock: ForecastClock
  } | null>(null)
  if (!plan) return null
  if (current?.plan === plan) return current.clock
  const clock = createForecastClock(Date.parse(plan.request.departure))
  setCurrent({ plan, clock })
  return clock
}
