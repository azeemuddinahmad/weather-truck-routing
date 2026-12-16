import { describe, expect, it } from 'vitest'
import { planOf, restStopAt, routeOf, threeRoutes } from '../test/plan'
import {
  checkpointPoints,
  findCheckpoint,
  routeLines,
  routesBounds,
} from './geojson'

describe('routeLines', () => {
  it('draws each route as a line tagged with its index', () => {
    const { routes } = threeRoutes()

    const lines = routeLines(routes)

    expect(lines.type).toBe('FeatureCollection')
    expect(lines.features).toHaveLength(3)
    lines.features.forEach((feature, i) => {
      expect(feature.geometry).toEqual({
        type: 'LineString',
        coordinates: routes[i].geometry,
      })
      expect(feature.properties).toEqual({ route: i })
    })
  })
})

describe('checkpointPoints', () => {
  it("places every route's checkpoints with their route, position in it and level", () => {
    const routes = [
      routeOf(0, { levels: ['low', 'severe'] }),
      routeOf(1, { levels: ['moderate', 'unknown', 'no_travel'] }),
    ]

    const points = checkpointPoints(routes)

    expect(points.features.map((feature) => feature.properties)).toEqual([
      { route: 0, checkpoint: 0, level: 'low' },
      { route: 0, checkpoint: 1, level: 'severe' },
      { route: 1, checkpoint: 0, level: 'moderate' },
      { route: 1, checkpoint: 1, level: 'unknown' },
      { route: 1, checkpoint: 2, level: 'no_travel' },
    ])
    const { lon, lat } = routes[1].checkpoints[2]
    expect(points.features[4].geometry).toEqual({
      type: 'Point',
      coordinates: [lon, lat],
    })
  })
})

describe('findCheckpoint', () => {
  it("finds a clicked feature's checkpoint", () => {
    const { routes } = threeRoutes()

    expect(findCheckpoint(routes, { route: 2, checkpoint: 3 })).toBe(
      routes[2].checkpoints[3],
    )
  })

  it('ignores properties that name no checkpoint', () => {
    const { routes } = threeRoutes()

    expect(findCheckpoint(routes, { route: 7, checkpoint: 0 })).toBeUndefined()
    expect(findCheckpoint(routes, { route: 0 })).toBeUndefined()
    expect(findCheckpoint(routes, null)).toBeUndefined()
  })
})

describe('routesBounds', () => {
  it('spans every route', () => {
    const routes = [
      routeOf(0, { levels: ['low', 'low'], start: [-100, 41] }),
      routeOf(1, { levels: ['low', 'low', 'low'], start: [-101, 39.5] }),
    ]

    const [[west, south], [east, north]] = routesBounds(routes)

    expect(west).toBe(-101)
    expect(south).toBe(39.5)
    expect(east).toBeCloseTo(-100 + 25 / 69, 5)
    expect(north).toBe(41)
  })

  it('includes rest stops off the simplified line', () => {
    const route = routeOf(0, {
      levels: ['low', 'low'],
      restStops: [{ ...restStopAt(10, 1), lat: 45 }],
    })

    expect(routesBounds(planOf([route]).routes)[1][1]).toBe(45)
  })
})
