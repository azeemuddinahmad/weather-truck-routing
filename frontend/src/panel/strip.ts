// The mile-by-mile risk strip's data: segments merged into runs of one level.
import type { Segment } from '../api/types'
import type { RiskLevel } from '../risk/rules'
import { riskLabel } from '../risk/scale'

// RiskRun is a stretch of route at one level, in miles from the origin.
export interface RiskRun {
  level: RiskLevel
  start: number
  end: number
}

// riskRuns merges neighbouring segments that share a level.
export function riskRuns(segments: readonly Segment[]): RiskRun[] {
  const runs: RiskRun[] = []
  for (const { start_mile, end_mile, level } of segments) {
    const last = runs.at(-1)
    if (last?.level === level) last.end = end_mile
    else runs.push({ level, start: start_mile, end: end_mile })
  }
  return runs
}

// describeRuns reads the strip out for screen readers.
export function describeRuns(runs: readonly RiskRun[]): string {
  return runs
    .map(
      ({ level, start, end }) =>
        `${riskLabel(level)} from mile ${Math.round(start)} to ${Math.round(end)}`,
    )
    .join(', ')
}
