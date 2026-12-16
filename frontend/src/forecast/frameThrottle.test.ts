import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubAnimationFrames } from '../test/animationFrames'
import { frameThrottle } from './frameThrottle'

let runFrame: () => void

beforeEach(() => {
  ;({ runFrame } = stubAnimationFrames())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('frameThrottle', () => {
  it('runs once per animation frame with the latest value', () => {
    const run = vi.fn()
    const throttle = frameThrottle(run)

    throttle.push(1)
    throttle.push(2)
    throttle.push(3)
    expect(run).not.toHaveBeenCalled()

    runFrame()
    expect(run).toHaveBeenCalledExactlyOnceWith(3)
  })

  it('waits for another frame for values pushed after one runs', () => {
    const run = vi.fn()
    const throttle = frameThrottle(run)

    throttle.push(1)
    runFrame()
    throttle.push(2)
    runFrame()

    expect(run.mock.calls).toEqual([[1], [2]])
  })

  it('drops a waiting value once cancelled', () => {
    const run = vi.fn()
    const throttle = frameThrottle(run)

    throttle.push(1)
    throttle.cancel()
    runFrame()

    expect(run).not.toHaveBeenCalled()
  })
})
