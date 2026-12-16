import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HEATMAP_UNAVAILABLE } from '../heatmap/corridorHeatmap'
import type { HeatmapState } from '../heatmap/useCorridorHeatmap'
import { createForecastClock, type ForecastClock } from './clock'
import { ForecastBar } from './ForecastBar'

// Vitest runs with TZ=UTC, so local times below are UTC.
const DEPARTURE = Date.parse('2026-12-17T15:00:00Z')
const READY: HeatmapState = {
  status: 'ready',
  firstHour: DEPARTURE,
  points: [],
}

let frames: FrameRequestCallback[]

function runFrame() {
  const waiting = frames
  frames = []
  act(() => waiting.forEach((callback) => callback(performance.now())))
}

function renderBar(heatmap: HeatmapState = READY): {
  clock: ForecastClock
  slider: HTMLInputElement
} {
  const clock = createForecastClock(DEPARTURE)
  render(<ForecastBar clock={clock} heatmap={heatmap} />)
  const slider = screen.getByRole<HTMLInputElement>('slider', {
    name: 'Weather and trucks at',
  })
  return { clock, slider }
}

beforeEach(() => {
  frames = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('ForecastBar', () => {
  it('offers 0–48 h from departure in quarter hours, starting at departure', () => {
    const { slider } = renderBar()

    expect(slider).toHaveAttribute('type', 'range')
    expect(slider).toHaveAttribute('min', '0')
    expect(slider).toHaveAttribute('max', String(48 * 60))
    expect(slider).toHaveAttribute('step', '15')
    expect(slider.value).toBe('0')
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      'Thu 3:00 PM UTC, departure',
    )
    expect(screen.getByText('Thu 3:00 PM UTC')).toBeInTheDocument()
  })

  it('labels the timeline every 12 hours in local time', () => {
    renderBar()

    expect(
      screen.getAllByTestId('forecast-tick').map((tick) => tick.textContent),
    ).toEqual(['Thu 3 PM', 'Fri 3 AM', 'Fri 3 PM', 'Sat 3 AM', 'Sat 3 PM'])
  })

  it('moves the clock once per animation frame while dragging', () => {
    const { clock, slider } = renderBar()
    const listener = vi.fn()
    clock.subscribe(listener)

    fireEvent.input(slider, { target: { value: '300' } })
    fireEvent.input(slider, { target: { value: '345' } })
    fireEvent.input(slider, { target: { value: '360' } })
    expect(listener).not.toHaveBeenCalled()

    runFrame()

    expect(listener).toHaveBeenCalledOnce()
    expect(clock.minutes()).toBe(360)
    expect(screen.getByText('Thu 9:00 PM UTC')).toBeInTheDocument()
    expect(screen.getByText('6 h after departure')).toBeInTheDocument()
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      'Thu 9:00 PM UTC, 6 h after departure',
    )
  })

  it('steps an hour per arrow key, a quarter hour with Shift, and jumps with Home and End', () => {
    const { clock, slider } = renderBar()

    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    runFrame()
    expect(clock.minutes()).toBe(60)
    expect(slider.value).toBe('60')

    fireEvent.keyDown(slider, { key: 'ArrowRight', shiftKey: true })
    runFrame()
    expect(clock.minutes()).toBe(75)

    fireEvent.keyDown(slider, { key: 'End' })
    runFrame()
    expect(clock.minutes()).toBe(48 * 60)
    expect(slider.value).toBe(String(48 * 60))

    fireEvent.keyDown(slider, { key: 'Home' })
    runFrame()
    expect(clock.minutes()).toBe(0)
  })

  it('keys the corridor shading to the risk scale once the heatmap is ready', () => {
    renderBar()

    const key = screen.getByRole('img', { name: /Corridor weather/ })
    expect(key).toHaveAccessibleName(
      'Corridor weather: shading from Low to No Travel; unshaded where the forecast is missing',
    )
  })

  it('says the heatmap is loading', () => {
    renderBar({ status: 'loading' })

    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading corridor weather…',
    )
  })

  it('says the heatmap is unavailable while the slider still moves the trucks', () => {
    const { clock, slider } = renderBar({
      status: 'unavailable',
      reason: 'refused',
    })

    expect(screen.getByRole('status')).toHaveTextContent(HEATMAP_UNAVAILABLE)
    fireEvent.input(slider, { target: { value: '120' } })
    runFrame()
    expect(clock.minutes()).toBe(120)
  })
})
