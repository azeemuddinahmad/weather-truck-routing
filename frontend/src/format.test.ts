import { describe, expect, it } from 'vitest'
import {
  formatClock,
  formatDuration,
  formatElapsed,
  formatHour,
  formatMiles,
  formatPounds,
  formatRate,
  formatSpeed,
} from './format'

// Vitest runs with TZ=UTC, so local times below are UTC.
describe('formatDuration', () => {
  it.each([
    [0, '0 min'],
    [29, '0 min'],
    [30, '1 min'],
    [45 * 60, '45 min'],
    [3600, '1 h 0 min'],
    [9 * 3600 + 54 * 60 + 20, '9 h 54 min'],
    [37 * 3600 + 5 * 60, '37 h 5 min'],
  ])('shows %i s as %s', (seconds, shown) => {
    expect(formatDuration(seconds)).toBe(shown)
  })
})

describe('formatMiles', () => {
  it('rounds to whole miles with separators', () => {
    expect(formatMiles(1213.46)).toBe('1,213 mi')
    expect(formatMiles(0)).toBe('0 mi')
  })
})

describe('formatPounds', () => {
  it('shows a load with separators', () => {
    expect(formatPounds(42_000)).toBe('42,000 lb')
  })
})

describe('formatClock', () => {
  it('shows a UTC time as a local weekday and time', () => {
    expect(formatClock('2026-12-17T03:57:40Z')).toBe('Thu 3:57 AM')
  })

  it('adds the zone when asked', () => {
    expect(formatClock('2026-12-17T15:00:00Z', { zone: true })).toBe(
      'Thu 3:00 PM UTC',
    )
  })
})

describe('formatHour', () => {
  it('shows a UTC time as a local weekday and hour', () => {
    expect(formatHour('2026-12-17T15:00:00Z')).toBe('Thu 3 PM')
    expect(formatHour('2026-12-18T03:00:00Z')).toBe('Fri 3 AM')
  })
})

describe('formatElapsed', () => {
  it.each([
    [15, '15 min'],
    [60, '1 h'],
    [6 * 60, '6 h'],
    [6 * 60 + 45, '6 h 45 min'],
    [48 * 60, '48 h'],
  ])('shows %i min as %s', (minutes, shown) => {
    expect(formatElapsed(minutes)).toBe(shown)
  })
})

describe('formatSpeed', () => {
  it('keeps one decimal, or says the reading is missing', () => {
    expect(formatSpeed(38)).toBe('38.0 mph')
    expect(formatSpeed(8.64)).toBe('8.6 mph')
    expect(formatSpeed(null)).toBe('No data')
  })
})

describe('formatRate', () => {
  it('keeps two decimals, or says the reading is missing', () => {
    expect(formatRate(0.125)).toBe('0.13 in/hr')
    expect(formatRate(0)).toBe('0.00 in/hr')
    expect(formatRate(null)).toBe('No data')
  })
})
