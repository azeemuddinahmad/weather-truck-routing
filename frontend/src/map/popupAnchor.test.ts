import { describe, expect, it } from 'vitest'
import { routeOf } from '../test/plan'
import { popupAnchor, routeNeighbours } from './popupAnchor'

// Screen vectors: x runs right, y runs down.
describe('popupAnchor', () => {
  it('keeps the popup off a route running up and to the right', () => {
    // The route runs through the up-right and down-left corners, so those stay clear.
    const direction: [number, number] = [10, -3]

    expect(popupAnchor(direction, [200, 150])).toBe('top-left') // popup down-right
    expect(popupAnchor(direction, [-200, -150])).toBe('bottom-right') // popup up-left
  })

  it('keeps the popup off a route running down and to the right', () => {
    const direction: [number, number] = [5, 5]

    expect(popupAnchor(direction, [100, -300])).toBe('bottom-left') // popup up-right
    expect(popupAnchor(direction, [-100, 300])).toBe('top-right') // popup down-left
  })

  it('may use any corner beside a level or upright route, picking the roomiest', () => {
    expect(popupAnchor([8, 0], [-50, -40])).toBe('bottom-right')
    expect(popupAnchor([0, 8], [60, 90])).toBe('top-left')
  })

  it('opens up and to the right when nothing favours a side', () => {
    expect(popupAnchor([0, 0], [0, 0])).toBe('bottom-left')
  })
})

describe('routeNeighbours', () => {
  const route = routeOf(0, { levels: ['low', 'low', 'low', 'low'] }) // miles 0, 25, 50, 75
  const at = (i: number) => {
    const { lon, lat } = route.checkpoints[i]
    return [lon, lat]
  }

  it('is the checkpoints either side of a checkpoint', () => {
    expect(routeNeighbours(route, 25)).toEqual([at(0), at(2)])
  })

  it('is the checkpoints either side of a mile between them', () => {
    expect(routeNeighbours(route, 40)).toEqual([at(1), at(2)])
  })

  it('uses the point itself at either end', () => {
    expect(routeNeighbours(route, 0)).toEqual([at(0), at(1)])
    expect(routeNeighbours(route, 75)).toEqual([at(2), at(3)])
  })
})
