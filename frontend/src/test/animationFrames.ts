// A hand-cranked requestAnimationFrame for tests: frames run only when a test says so.
import { act } from '@testing-library/react'
import { vi } from 'vitest'

// stubAnimationFrames replaces requestAnimationFrame; call its runFrame to paint one frame.
export function stubAnimationFrames(): { runFrame: () => void } {
  const waiting = new Map<number, FrameRequestCallback>()
  let next = 1
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    waiting.set(next, callback)
    return next++
  })
  vi.stubGlobal('cancelAnimationFrame', (handle: number) =>
    waiting.delete(handle),
  )
  return {
    runFrame() {
      const callbacks = [...waiting.values()]
      waiting.clear()
      act(() => callbacks.forEach((callback) => callback(performance.now())))
    },
  }
}
