// Where a map popup opens, so it covers neither the route nor its neighbouring checkpoints.
import type { PlannedRoute } from '../api/types'

// PopupAnchor is the popup corner pinned to the point; the popup opens away from it.
export type PopupAnchor =
  'bottom-left' | 'bottom-right' | 'top-left' | 'top-right'

type Vector = [x: number, y: number] // screen pixels, y down

// Each anchor with the screen direction its popup opens in, in order of preference.
const CORNERS: readonly [PopupAnchor, Vector][] = [
  ['bottom-left', [1, -1]],
  ['bottom-right', [-1, -1]],
  ['top-left', [1, 1]],
  ['top-right', [-1, 1]],
]

// popupAnchor opens the popup in a corner the route doesn't run through, toward `room`.
// A line through the point crosses two opposite corners; the other two stay clear of it.
export function popupAnchor(direction: Vector, room: Vector): PopupAnchor {
  const [dx, dy] = direction
  const crossed = Math.sign(dx) * Math.sign(dy)
  let best: PopupAnchor = CORNERS[0][0]
  let bestScore = -Infinity
  for (const [anchor, [x, y]] of CORNERS) {
    if (crossed !== 0 && x * y === crossed) continue
    const score = x * room[0] + y * room[1]
    if (score > bestScore) {
      best = anchor
      bestScore = score
    }
  }
  return best
}

// routeNeighbours is the pair of checkpoints around `mile`, for the route's local direction.
export function routeNeighbours(
  route: PlannedRoute,
  mile: number,
): [[number, number], [number, number]] {
  const points = route.checkpoints
  const from = points.findLast((point) => point.mile < mile) ?? points[0]
  const to =
    points.find((point) => point.mile > mile) ?? points[points.length - 1]
  return [
    [from.lon, from.lat],
    [to.lon, to.lat],
  ]
}
