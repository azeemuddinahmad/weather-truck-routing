/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fitPadding, PANELS } from './fitPadding'

// Vitest stubs CSS imports, so the stylesheet is read from disk.
const css = readFileSync(join(import.meta.dirname, '../index.css'), 'utf8')

// px reads a length custom property from a CSS block, e.g. `--gap: 16px`.
function px(block: string, name: string): number {
  const match = block.match(new RegExp(`${name}:\\s*(\\d+)px`))
  if (!match) throw new Error(`${name} isn't in the block`)
  return Number(match[1])
}

describe('fitPadding', () => {
  it('leaves an even margin on a phone, where the panels sit below the map', () => {
    expect(fitPadding(390)).toEqual({
      top: 40,
      right: 40,
      bottom: 40,
      left: 40,
    })
    expect(fitPadding(PANELS.wideFrom - 1)).toEqual(fitPadding(390))
  })

  it('keeps the routes clear of the trip sheet, forecast dock and zoom buttons on a wide map', () => {
    const padding = fitPadding(PANELS.roomyFrom)

    expect(padding.left).toBeGreaterThan(PANELS.sheet + 2 * PANELS.gap)
    expect(padding.bottom).toBeGreaterThan(PANELS.dockBottom + PANELS.dock)
    expect(padding.right).toBeGreaterThan(PANELS.gap + PANELS.ctrl)
    expect(padding.top).toBe(40)
    expect(fitPadding(1440)).toEqual(padding)
  })

  it('clears the taller, raised dock on a mid-width map', () => {
    const padding = fitPadding(PANELS.roomyFrom - 1)

    expect(padding.bottom).toBeGreaterThan(
      PANELS.stackedDockBottom + PANELS.stackedDock,
    )
    expect(fitPadding(PANELS.wideFrom)).toEqual(padding)
  })
})

describe('PANELS', () => {
  it("matches index.css's layout tokens and breakpoints", () => {
    const root = css.slice(css.indexOf(':root {'), css.indexOf('}'))
    const midStart = css.indexOf(
      `@media (max-width: ${PANELS.roomyFrom - 1}px)`,
    )
    const mid = css.slice(midStart, css.indexOf('}', midStart))

    expect(px(root, '--sheet-w')).toBe(PANELS.sheet)
    expect(px(root, '--gap')).toBe(PANELS.gap)
    expect(px(root, '--ctrl')).toBe(PANELS.ctrl)
    expect(px(root, '--dock-h')).toBe(PANELS.dock)
    expect(px(root, '--dock-bottom')).toBe(PANELS.dockBottom)
    expect(midStart).toBeGreaterThan(-1)
    expect(px(mid, '--dock-h')).toBe(PANELS.stackedDock)
    expect(px(mid, '--dock-bottom')).toBe(PANELS.stackedDockBottom)
    expect(css).toContain(`@media (max-width: ${PANELS.wideFrom - 1}px)`)
    // The forecast stacks when the dock, the screen less the sheet and 3 gaps, is that narrow.
    const stackedDockWidth =
      PANELS.roomyFrom - 1 - PANELS.sheet - 3 * PANELS.gap
    expect(css).toContain(`@container (max-width: ${stackedDockWidth}px)`)
  })
})
