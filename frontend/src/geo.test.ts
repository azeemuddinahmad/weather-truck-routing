import { describe, expect, it } from 'vitest'
import { haversineMiles, mercatorScale, MILES_PER_DEGREE } from './geo'

describe('haversineMiles', () => {
  it('measures a degree along the equator or a meridian', () => {
    expect(haversineMiles([0, 0], [1, 0])).toBeCloseTo(MILES_PER_DEGREE, 9)
    expect(haversineMiles([-105, 40], [-105, 41])).toBeCloseTo(
      MILES_PER_DEGREE,
      9,
    )
  })

  it('measures Salt Lake City to Cheyenne as the crow flies', () => {
    expect(haversineMiles([-111.891, 40.7608], [-104.8202, 41.14])).toBeCloseTo(
      370,
      0,
    )
  })
})

describe('mercatorScale', () => {
  it('is 1 at the equator and doubles by 60°', () => {
    expect(mercatorScale(0)).toBe(1)
    expect(mercatorScale(60)).toBeCloseTo(2, 9)
  })
})
