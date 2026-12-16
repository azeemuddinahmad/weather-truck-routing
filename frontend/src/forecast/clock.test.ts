import { describe, expect, it, vi } from 'vitest'
import { createForecastClock } from './clock'

const DEPARTURE = Date.parse('2026-12-17T15:00:00Z')

describe('createForecastClock', () => {
  it('starts at departure', () => {
    const clock = createForecastClock(DEPARTURE)

    expect(clock.minutes()).toBe(0)
    expect(clock.time()).toBe(DEPARTURE)
  })

  it('tells subscribers when the slider time changes', () => {
    const clock = createForecastClock(DEPARTURE)
    const listener = vi.fn()
    clock.subscribe(listener)

    clock.set(90)

    expect(listener).toHaveBeenCalledOnce()
    expect(clock.minutes()).toBe(90)
    expect(clock.time()).toBe(DEPARTURE + 90 * 60_000)
  })

  it('stays quiet when the time is unchanged', () => {
    const clock = createForecastClock(DEPARTURE)
    const listener = vi.fn()
    clock.subscribe(listener)

    clock.set(0)

    expect(listener).not.toHaveBeenCalled()
  })

  it('stops telling a subscriber once it unsubscribes', () => {
    const clock = createForecastClock(DEPARTURE)
    const listener = vi.fn()
    const unsubscribe = clock.subscribe(listener)

    unsubscribe()
    clock.set(30)

    expect(listener).not.toHaveBeenCalled()
  })
})
