// The forecast slider's timeline: minutes after departure, and the heatmap frame they show.
import { HEATMAP_HOURS } from '../heatmap/corridorHeatmap'

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
const LAST_FRAME = HEATMAP_HOURS - 1

export const FORECAST_MINUTES = LAST_FRAME * 60 // the slider runs 0–48 h after departure
export const SLIDER_STEP_MINUTES = 15 // fine enough for the trucks to glide while dragging

// Arrow keys move one heatmap hour; Shift moves one slider step.
const KEY_STEPS: Readonly<Record<string, number>> = {
  ArrowRight: 60,
  ArrowUp: 60,
  ArrowLeft: -60,
  ArrowDown: -60,
  PageUp: 360,
  PageDown: -360,
}

// sliderTime is the moment the slider shows: `minutes` after departure, in epoch ms.
export function sliderTime(departure: number, minutes: number): number {
  return departure + minutes * MINUTE_MS
}

// frameAt is the heatmap frame for `time`: the Open-Meteo hour ending at or after it.
// `firstHour` is frame 0's hour label, so frame k is departure + k h, clamped to 0–48.
export function frameAt(firstHour: number, time: number): number {
  const frame = Math.ceil((time - firstHour) / HOUR_MS)
  return Math.min(Math.max(frame, 0), LAST_FRAME)
}

// keyedMinutes is where a key moves the slider from `minutes`, or null for keys it ignores.
export function keyedMinutes(
  key: string,
  minutes: number,
  shift: boolean,
): number | null {
  if (key === 'Home') return 0
  if (key === 'End') return FORECAST_MINUTES
  const step = KEY_STEPS[key]
  if (step === undefined) return null
  const move =
    shift && Math.abs(step) === 60
      ? Math.sign(step) * SLIDER_STEP_MINUTES
      : step
  return Math.min(Math.max(minutes + move, 0), FORECAST_MINUTES)
}
