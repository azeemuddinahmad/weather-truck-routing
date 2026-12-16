// Trip planning state: one request at a time, cancelled when a newer trip replaces it.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, planTrip } from '../api/client'
import type { TripPlan, TripRequest } from '../api/types'

// PlanState is where the latest trip's plan stands.
export type PlanState =
  | { status: 'idle' }
  | { status: 'loading'; trip: TripRequest }
  | { status: 'failed'; error: ApiError }
  | { status: 'ready'; plan: TripPlan }

// useTripPlan plans trips one at a time; a new trip cancels the one under way.
export function useTripPlan(): [PlanState, (trip: TripRequest) => void] {
  const [state, setState] = useState<PlanState>({ status: 'idle' })
  const request = useRef<AbortController>(undefined)

  useEffect(() => () => request.current?.abort(), [])

  const plan = useCallback(async (trip: TripRequest) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState({ status: 'loading', trip })
    try {
      const result = await planTrip(trip, controller.signal)
      if (!controller.signal.aborted)
        setState({ status: 'ready', plan: result })
    } catch (caught) {
      if (controller.signal.aborted) return
      const error =
        caught instanceof ApiError
          ? caught
          : new ApiError('Planning failed. Try again.')
      setState({ status: 'failed', error })
    }
  }, [])

  return [state, plan]
}
