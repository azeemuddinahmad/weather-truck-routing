// Animation-frame throttling, so bursts of input events do one update per painted frame.

// FrameThrottle passes on at most one value per animation frame: the latest pushed.
export interface FrameThrottle<T> {
  push(value: T): void
  cancel(): void
}

// frameThrottle calls `run` on the next animation frame with the last value pushed before it.
export function frameThrottle<T>(run: (value: T) => void): FrameThrottle<T> {
  let handle: number | null = null
  let latest: T
  return {
    push(value) {
      latest = value
      handle ??= requestAnimationFrame(() => {
        handle = null
        run(latest)
      })
    },
    cancel() {
      if (handle !== null) cancelAnimationFrame(handle)
      handle = null
    },
  }
}
