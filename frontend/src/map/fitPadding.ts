// Camera padding that keeps fitted routes in the part of the map no panel covers.
import type { PaddingOptions } from 'maplibre-gl'

// PANELS mirrors index.css's floating layout in px; its test checks the stylesheet agrees.
export const PANELS = {
  wideFrom: 761, // narrower maps have every panel below them
  roomyFrom: 1201, // narrower wide maps stack the dock in two rows and lift it
  sheet: 392, // --sheet-w
  gap: 16, // --gap
  ctrl: 30, // --ctrl, a zoom button
  dock: 92, // --dock-h
  dockBottom: 44, // --dock-bottom
  stackedDock: 132, // --dock-h below roomyFrom
  stackedDockBottom: 80, // --dock-bottom below roomyFrom
} as const

const MARGIN = 40

// fitPadding is the padding for fitting routes on a map `width` px wide.
export function fitPadding(width: number): Required<PaddingOptions> {
  if (width < PANELS.wideFrom) {
    return { top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN }
  }
  const stacked = width < PANELS.roomyFrom
  const dock = stacked
    ? PANELS.stackedDockBottom + PANELS.stackedDock
    : PANELS.dockBottom + PANELS.dock
  return {
    top: MARGIN,
    right: PANELS.ctrl + MARGIN, // clear of the zoom buttons
    bottom: dock + MARGIN,
    left: PANELS.sheet + 2 * PANELS.gap + MARGIN,
  }
}
