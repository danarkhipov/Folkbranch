import { describe, expect, it } from 'vitest'
import { MIN_ZOOM } from '../lib/graph/fit'
import { DOT_STEP, GRID_SHEETS, PAPER_SHEETS, sheetAt, sheetSize } from '../lib/graph/paper'

const ZOOMS = Array.from({ length: 900 }, (_, i) => MIN_ZOOM * 1.007 ** i).filter((k) => k <= 2.4)
const seen = (k: number) => PAPER_SHEETS.filter((s) => s.opacity(k) > 0)

describe('the dotted paper', () => {
  it('always has dots in full or in two halves, neither dense nor lost, at every zoom', () => {
    for (const k of ZOOMS) {
      const sheets = seen(k)
      expect(sheets.reduce((sum, s) => sum + s.opacity(k), 0), `zoom ${k}`).toBeGreaterThan(0.99)
      // Dots seen at half strength or more stand 13 to 53 px apart on the screen.
      for (const s of sheets.filter((s) => s.opacity(k) >= 0.5)) {
        expect(s.step * s.scale * k, `zoom ${k}`).toBeGreaterThan(13)
        expect(s.step * s.scale * k, `zoom ${k}`).toBeLessThan(54)
      }
    }
  })

  it('never changes at a jump: a hundredth more zoom changes no sheet by more than a twelfth', () => {
    // The first level leaves at once when its double-size drawing already covers it, so the two are taken together.
    const look = (k: number) => [Math.max(PAPER_SHEETS[0].opacity(k), PAPER_SHEETS.at(-1)!.opacity(k)), ...PAPER_SHEETS.slice(1, -1).map((s) => s.opacity(k))]
    for (const k of ZOOMS) look(k * 1.01).forEach((o, i) => expect(Math.abs(o - look(k)[i]), `sheet ${i} at ${k}`).toBeLessThan(1 / 12))
  })

  it.each([[0, 0, 'dots'], [1234.5, 1440, 'dots'], [-98765, 390, 'dots'], [4e5, 2560, 'dots'], [1234.5, 1440, 'grid'], [-98765, 390, 'grid']])('keeps every mark on the marks of the chart and covers the canvas, middle at %d, %d px wide, %s', (centre, canvas, pattern) => {
    const sheets = pattern === 'grid' ? GRID_SHEETS : PAPER_SHEETS, step = pattern === 'grid' ? 24 : DOT_STEP
    const size = sheetSize(canvas, step)
    for (const k of ZOOMS) for (const s of sheets.filter((s) => s.opacity(k) > 0)) {
      const at = sheetAt(s, centre, size, step), dot = (at + s.step * s.scale / 2 - step / 2) / step
      expect(Math.abs(dot - Math.round(dot))).toBeLessThan(1e-6)
      expect(at).toBeLessThanOrEqual(centre - canvas / 2 / k)
      expect(at + size * s.scale).toBeGreaterThanOrEqual(centre + canvas / 2 / k)
    }
  })
})
