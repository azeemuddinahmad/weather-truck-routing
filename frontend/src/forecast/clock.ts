// The slider's time as a tiny store, so the map follows it without React re-rendering.
import { sliderTime } from './timeline'

// ForecastClock holds the slider's minutes after departure; subscribers hear each change.
export interface ForecastClock {
  readonly departure: number // epoch ms
  minutes(): number
  time(): number // epoch ms the slider shows
  set(minutes: number): void
  subscribe(listener: () => void): () => void // returns the unsubscribe
}

// createForecastClock starts a clock at departure, as the slider does.
export function createForecastClock(departure: number): ForecastClock {
  let minutes = 0
  const listeners = new Set<() => void>()
  return {
    departure,
    minutes: () => minutes,
    time: () => sliderTime(departure, minutes),
    set(next) {
      if (next === minutes) return
      minutes = next
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
