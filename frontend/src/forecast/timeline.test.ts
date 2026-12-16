import { describe, expect, it } from 'vitest'
import { FORECAST_MINUTES, frameAt, keyedMinutes, sliderTime } from './timeline'

const HOUR_MS = 3_600_000
// Open-Meteo labels the hour 08:00–09:00 by its end; it holds an 08:20 departure.
const FIRST_HOUR = Date.parse('2026-12-17T09:00:00Z')

describe('frameAt', () => {
  it('shows frame 0 from departure until the first hour ends', () => {
    expect(frameAt(FIRST_HOUR, Date.parse('2026-12-17T08:20:00Z'))).toBe(0)
    expect(frameAt(FIRST_HOUR, Date.parse('2026-12-17T08:59:59Z'))).toBe(0)
    expect(frameAt(FIRST_HOUR, FIRST_HOUR)).toBe(0)
  })

  it('moves to the next frame just after an hour ends, as checkpoint ETAs do', () => {
    expect(frameAt(FIRST_HOUR, FIRST_HOUR + 1)).toBe(1)
    expect(frameAt(FIRST_HOUR, FIRST_HOUR + HOUR_MS)).toBe(1)
    expect(frameAt(FIRST_HOUR, FIRST_HOUR + HOUR_MS + 1)).toBe(2)
  })

  it('maps departure + k h to frame k', () => {
    const departure = Date.parse('2026-12-17T08:20:00Z')
    for (const k of [0, 1, 12, 47, 48]) {
      expect(frameAt(FIRST_HOUR, departure + k * HOUR_MS)).toBe(k)
    }
  })

  it('keeps to frames 0–48', () => {
    expect(frameAt(FIRST_HOUR, FIRST_HOUR - 5 * HOUR_MS)).toBe(0)
    expect(frameAt(FIRST_HOUR, FIRST_HOUR + 60 * HOUR_MS)).toBe(48)
  })
})

describe('sliderTime', () => {
  it('is the departure plus the slider minutes', () => {
    const departure = Date.parse('2026-12-17T08:20:00Z')
    expect(sliderTime(departure, 0)).toBe(departure)
    expect(sliderTime(departure, 90)).toBe(departure + 1.5 * HOUR_MS)
  })
})

describe('keyedMinutes', () => {
  it('steps an hour with the arrow keys and a quarter hour with Shift', () => {
    expect(keyedMinutes('ArrowRight', 60, false)).toBe(120)
    expect(keyedMinutes('ArrowUp', 60, false)).toBe(120)
    expect(keyedMinutes('ArrowLeft', 60, false)).toBe(0)
    expect(keyedMinutes('ArrowDown', 60, false)).toBe(0)
    expect(keyedMinutes('ArrowRight', 60, true)).toBe(75)
    expect(keyedMinutes('ArrowLeft', 60, true)).toBe(45)
  })

  it('steps 6 hours with Page Up and Page Down', () => {
    expect(keyedMinutes('PageUp', 60, false)).toBe(420)
    expect(keyedMinutes('PageDown', 420, false)).toBe(60)
  })

  it('jumps to departure and to 48 h with Home and End', () => {
    expect(keyedMinutes('Home', 600, false)).toBe(0)
    expect(keyedMinutes('End', 600, false)).toBe(FORECAST_MINUTES)
  })

  it('stays within 0–48 h', () => {
    expect(keyedMinutes('ArrowLeft', 30, false)).toBe(0)
    expect(keyedMinutes('PageUp', FORECAST_MINUTES - 60, false)).toBe(
      FORECAST_MINUTES,
    )
  })

  it('leaves other keys to the browser', () => {
    expect(keyedMinutes('Tab', 60, false)).toBeNull()
    expect(keyedMinutes('a', 60, false)).toBeNull()
  })
})
