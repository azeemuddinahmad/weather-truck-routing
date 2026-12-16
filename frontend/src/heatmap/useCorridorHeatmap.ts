// The corridor heatmap of the current plan, loaded once the plan's routes are on screen.
import { useEffect, useRef, useState } from 'react'
import type { TripPlan } from '../api/types'
import { fetchRiskRules, type RiskRules } from '../risk/rules'
import { loadCorridorHeatmap, type CorridorHeatmap } from './corridorHeatmap'

// HeatmapState is a plan's heatmap, or that it is still loading.
export type HeatmapState = { status: 'loading' } | CorridorHeatmap

const LOADING: HeatmapState = { status: 'loading' }

// useCorridorHeatmap fetches each plan's heatmap once; a new plan cancels the one under way.
// It starts in an effect, after the plan's routes have rendered, so it never delays them.
export function useCorridorHeatmap(plan: TripPlan | null): HeatmapState | null {
  const [loaded, setLoaded] = useState<{
    plan: TripPlan
    heatmap: CorridorHeatmap
  } | null>(null)
  // The rules table is the same for every plan; a failed fetch is retried with the next one.
  const rules = useRef<Promise<RiskRules>>(undefined)

  useEffect(() => {
    if (!plan) return
    const controller = new AbortController()
    const { signal } = controller
    rules.current ??= fetchRiskRules().catch((error: unknown) => {
      rules.current = undefined
      throw error
    })
    const pending = rules.current

    async function load(current: TripPlan): Promise<CorridorHeatmap> {
      try {
        return await loadCorridorHeatmap({
          grid: current.corridor_grid,
          departure: new Date(current.request.departure),
          loadLb: current.request.load_lb,
          rules: await pending,
          signal,
        })
      } catch {
        return { status: 'unavailable', reason: 'failed' }
      }
    }

    load(plan).then((heatmap) => {
      // A forecast can land after its plan is replaced; only the current plan's counts.
      if (!signal.aborted) setLoaded({ plan, heatmap })
    })
    return () => controller.abort()
  }, [plan])

  if (!plan) return null
  return loaded?.plan === plan ? loaded.heatmap : LOADING
}
