import { describe, expect, it, vi } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chartToSvg } from '../lib/chart-svg'
import { layoutFamily } from '../lib/graph/layout'
import { planPrint, titleHeight, titleScale } from '../lib/print-legend'
import { packLegend, printLegendModel } from '../lib/legend-layout'
import { SYMBOLS, swatchShapes } from '../lib/legend-symbols'
import { CUSTOM_LIMITS, marginOf, pageSize, planOneSheet } from '../lib/graph/print-plan'

const measure = (text: string, size: number) => text.length * size * 0.52
const fonts = () => vi.stubGlobal('fetch', async (url: string) => {
  const bytes = await readFile(join(process.cwd(), 'public', url))
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
})

describe('the SVG page is the PDF page in vector', () => {
  it('has the page size, the key as outlines (no text elements, each letter once) and the title block', async () => {
    fonts()
    try {
      const layout = layoutFamily({ persons: [], parentChild: [], unions: [] }, { print: true })
      layout.bounds = { x: 0, y: 0, w: 600, h: 400 }
      const model = printLegendModel({ symbolsTitle: 'Lines', symbols: SYMBOLS.slice(0, 4).map((s) => ({ label: s.short, shapes: swatchShapes(s.swatch) })), markers: [], ties: undefined })
      const r = planPrint({ layout, persons: new Map(), paper: 'A4', mode: 'one', namePt: 8, model, placement: 'left', legendSize: 'small', orientation: 'landscape', measure, title: titleHeight('A4') })
      const svg = await chartToSvg({ layout, persons: [], plan: r.plan, title: 'Family', hiddenLabel: 'Hidden', legend: r.legend, legendBox: r.legendBox, block: { name: 'Family', meta: '4 people · 9 Dec 2026', scale: titleScale('A4') } })
      const [W, H] = pageSize('A4', true)
      expect(svg.startsWith('<?xml')).toBe(true)
      expect(svg).toContain(`viewBox="0 0 ${Math.round(W * 100) / 100} ${Math.round(H * 100) / 100}"`)
      expect(svg).not.toContain('<text')
      const uses = (svg.match(/<use /g) ?? []).length, defs = (svg.match(/<path id="/g) ?? []).length
      expect(uses).toBeGreaterThan(20)
      expect(defs).toBeLessThan(uses)
      expect(svg).toContain('Family</title>')
    } finally { vi.unstubAllGlobals() }
  })
})

describe('paper, margins and the title block', () => {
  const layout = layoutFamily({ persons: [], parentChild: [], unions: [] }, { print: true })
  layout.bounds = { x: 0, y: 0, w: 1000, h: 600 }
  it('margin presets are 6, 10 and 16 mm', () => {
    expect(marginOf('A4', 'narrow') / 72 * 25.4).toBeCloseTo(6)
    expect(marginOf('A4', 'normal') / 72 * 25.4).toBeCloseTo(10)
    expect(marginOf('A4', 'wide') / 72 * 25.4).toBeCloseTo(16)
    const wide = planOneSheet(layout, 'A4', { margin: 'wide' }), narrow = planOneSheet(layout, 'A4', { margin: 'narrow' })
    expect(narrow.scale).toBeGreaterThan(wide.scale)
    expect(wide.area.x).toBeCloseTo(marginOf('A4', 'wide'))
  })
  it('a custom size in millimetres is a paper of its own, turned either way', () => {
    expect(pageSize([200, 300], true).map(Math.round)).toEqual([850, 567])
    expect(pageSize([300, 200], false).map(Math.round)).toEqual([567, 850])
    const p = planOneSheet(layout, [250, 350])
    expect(p.widthPt).toBeGreaterThan(p.heightPt)
    expect(CUSTOM_LIMITS.min).toBeLessThan(CUSTOM_LIMITS.max)
  })
  it('the title block takes room from the top, on the margin\'s grid, and the key stays below it', () => {
    const none = planPrint({ layout, persons: new Map(), paper: 'A4', mode: 'one', namePt: 8, model: null, placement: 'none', legendSize: 'small', orientation: 'landscape', measure })
    const titled = planPrint({ layout, persons: new Map(), paper: 'A4', mode: 'one', namePt: 8, model: null, placement: 'none', legendSize: 'small', orientation: 'landscape', measure, title: titleHeight('A4') })
    expect(titled.plan.area.y).toBeCloseTo(none.plan.area.y + titleHeight('A4'))
    expect(titled.plan.scale).toBeLessThanOrEqual(none.plan.scale)
    const model = printLegendModel({ symbolsTitle: 'L', symbols: SYMBOLS.slice(0, 3).map((s) => ({ label: s.short, shapes: swatchShapes(s.swatch) })), markers: [], ties: undefined })
    const left = planPrint({ layout, persons: new Map(), paper: 'A4', mode: 'one', namePt: 8, model, placement: 'left', legendSize: 'small', orientation: 'landscape', measure, title: titleHeight('A4') })
    expect(left.legendBox!.y).toBeGreaterThanOrEqual(marginOf('A4') + titleHeight('A4') - 0.01)
    expect(packLegend(model, { size: 7, fit: 'height', limit: 400, measure })).not.toBeNull()
  })
})
