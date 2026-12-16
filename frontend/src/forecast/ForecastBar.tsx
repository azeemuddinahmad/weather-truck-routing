import {
  useEffect,
  useMemo,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { formatClock, formatElapsed, formatHour } from '../format'
import { HEATMAP_UNAVAILABLE } from '../heatmap/corridorHeatmap'
import type { HeatmapState } from '../heatmap/useCorridorHeatmap'
import { heatmapKeyGradient } from '../map/heatmapStyle'
import { riskLabel } from '../risk/scale'
import type { ForecastClock } from './clock'
import { frameThrottle } from './frameThrottle'
import {
  FORECAST_MINUTES,
  keyedMinutes,
  SLIDER_STEP_MINUTES,
  sliderTime,
} from './timeline'

export const SLIDER_ID = 'forecast-slider' // the slider's id, for skip links
const TICK_HOURS = [0, 12, 24, 36, 48]
const RAMP = heatmapKeyGradient()

interface ForecastBarProps {
  clock: ForecastClock // the plan's clock; the map follows it without React
  heatmap: HeatmapState
}

// ForecastBar is the 0–48 h slider that moves the heatmap and trucks, with the heatmap's key.
// The input is uncontrolled and feeds the clock once per frame, so only this bar re-renders.
export function ForecastBar({ clock, heatmap }: ForecastBarProps) {
  const minutes = useSyncExternalStore(clock.subscribe, clock.minutes)
  const throttle = useMemo(
    () => frameThrottle((value: number) => clock.set(value)),
    [clock],
  )
  useEffect(() => () => throttle.cancel(), [throttle])

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const target = event.currentTarget
    const next = keyedMinutes(event.key, Number(target.value), event.shiftKey)
    if (next === null) return
    event.preventDefault()
    target.value = String(next)
    throttle.push(next)
  }

  // The tick labels depend on the departure alone, not on where the slider is.
  const ticks = useMemo(
    () =>
      TICK_HOURS.map((hours) => ({
        hours,
        label: formatHour(sliderTime(clock.departure, hours * 60)),
      })),
    [clock.departure],
  )

  const time = formatClock(sliderTime(clock.departure, minutes), { zone: true })
  const elapsed =
    minutes === 0 ? null : `${formatElapsed(minutes)} after departure`
  const progress = { '--progress': minutes / FORECAST_MINUTES } as CSSProperties

  return (
    <section className="forecast" aria-label="Forecast time">
      <div className="forecast__readout">
        <label htmlFor={SLIDER_ID} className="forecast__label">
          Weather and trucks at
        </label>
        <p className="forecast__time">{time}</p>
        <p className="forecast__elapsed">{elapsed ?? 'Departure'}</p>
      </div>

      <div className="forecast__timeline">
        <input
          id={SLIDER_ID}
          className="forecast__slider"
          type="range"
          min={0}
          max={FORECAST_MINUTES}
          step={SLIDER_STEP_MINUTES}
          defaultValue={0}
          style={progress}
          aria-valuetext={`${time}, ${elapsed ?? 'departure'}`}
          onChange={(event) => throttle.push(Number(event.currentTarget.value))}
          onKeyDown={onKeyDown}
        />
        <ol className="forecast__ticks" aria-hidden="true">
          {ticks.map(({ hours, label }) => (
            <li
              key={hours}
              data-testid="forecast-tick"
              className={
                hours % 24 === 12
                  ? 'forecast__tick forecast__tick--minor'
                  : 'forecast__tick'
              }
              style={
                { '--at': (hours * 60) / FORECAST_MINUTES } as CSSProperties
              }
            >
              {label}
            </li>
          ))}
        </ol>
      </div>

      <div className="forecast__weather">
        {/* Always in the page: screen readers skip live regions that arrive with their text. */}
        <p
          role="status"
          className={
            heatmap.status === 'unavailable'
              ? 'forecast__status forecast__status--unavailable'
              : 'forecast__status'
          }
        >
          {statusText(heatmap)}
        </p>
        {heatmap.status === 'ready' && <HeatmapKey />}
      </div>
    </section>
  )
}

function statusText(heatmap: HeatmapState): string {
  switch (heatmap.status) {
    case 'loading':
      return 'Loading corridor weather…'
    case 'unavailable':
      return HEATMAP_UNAVAILABLE
    case 'ready':
      return ''
  }
}

// HeatmapKey reads the corridor shading: the risk scale as a ramp, Low to No Travel.
function HeatmapKey() {
  const low = riskLabel('low')
  const high = riskLabel('no_travel')
  return (
    <div
      className="heatmap-key"
      role="img"
      aria-label={`Corridor weather: shading from ${low} to ${high}; unshaded where the forecast is missing`}
    >
      <span className="heatmap-key__title" aria-hidden="true">
        Corridor weather
      </span>
      <span className="heatmap-key__ramp" style={{ backgroundImage: RAMP }} />
      <span className="heatmap-key__ends" aria-hidden="true">
        <span>{low}</span>
        <span>{high}</span>
      </span>
    </div>
  )
}
