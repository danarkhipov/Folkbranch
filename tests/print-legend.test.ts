import { describe, expect, it } from 'vitest'
import { SYMBOLS, swatchShapes, usedSymbols } from '../lib/legend-symbols'
import { opBox, packLegend, printLegendModel, type LegendModel } from '../lib/legend-layout'
import { pageSize, marginOf, PAPERS, type Paper } from '../lib/graph/print-plan'
import { layoutFamily, type Layout } from '../lib/graph/layout'
import { LEGEND_SIZES, planPicture, planPrint, type Placement } from '../lib/print-legend'
import type { PrintMark } from '../lib/chart-style'

const measure = (text: string, size: number) => text.length * size * 0.52
const mark: PrintMark = { paths: ['M4 4h16'], fg: '#333333', bg: '#ffffff', border: '#999999' }
const union = (kind: 'marriage' | 'civil', endKind: '' | 'divorced' | 'separated' | 'widowed' = '') => ({ union: { kind, endDate: '', endKind } })

describe('the symbols a printed key explains are the ones on the page', () => {
  it('lists nothing that is not drawn', () => {
    expect(usedSymbols({ persons: [{ sex: 'M' }], edges: [], unions: [] })).toEqual(['man'])
    expect(usedSymbols({ persons: [{ sex: 'M' }, { sex: 'F' }], edges: [{ style: 'solid' }], unions: [union('marriage')] })).toEqual(['man', 'woman', 'marriage', 'birth'])
  })
  it('names each kind of line and each end of a union once, in the legend\'s order', () => {
    const used = usedSymbols({
      persons: [{ sex: 'F', certainty: 'assumed' }],
      edges: [{ style: 'step' }, { style: 'adopted' }, { style: 'assumed' }, { style: 'adopted' }],
      unions: [union('civil'), union('marriage', 'divorced'), union('marriage', 'separated'), union('marriage', 'widowed')],
    })
    expect(used).toEqual(['woman', 'partners', 'divorce', 'separation', 'widowed', 'adopted', 'step', 'uncertain-link', 'uncertain-person'])
  })
  it('does not count a person hidden from the reader, and reads an end date alone as a divorce', () => {
    expect(usedSymbols({ persons: [{ sex: 'M', hidden: true }], edges: [], unions: [{ union: { kind: 'marriage', endDate: '1990', endKind: undefined } }] })).toEqual(['divorce'])
  })
  it('gives every symbol a swatch and a short label that is no longer than the long one', () => {
    for (const s of SYMBOLS) { expect(swatchShapes(s.swatch).length).toBeGreaterThan(0); expect(s.short.length).toBeLessThanOrEqual(s.label.length) }
    expect(SYMBOLS.find((s) => s.id === 'marriage')!.short).toBe('Marriage')
  })
})

/** A chart as the planner sees it: cards on a grid inside bounds. */
const chart = (w: number, h: number, rows: number, perRow: number): Layout => {
  const l = layoutFamily({ persons: [], parentChild: [], unions: [] }, { print: true })
  l.bounds = { x: 0, y: 0, w, h }
  l.cards = new Map(Array.from({ length: rows * perRow }, (_, i) => [`p${i}`, { id: `p${i}`, x: 60 + (i % perRow) * ((w - 120) / Math.max(1, perRow - 1)), y: Math.floor(i / perRow) * ((h - 260) / Math.max(1, rows - 1)) }]))
  return l
}
const CHARTS = { tiny: chart(700, 520, 2, 4), demo: chart(4300, 1700, 6, 14), big: chart(12000, 3400, 8, 38) }
const model = (symbols: number, categories: number, perCategory: number, ties = 0): LegendModel => printLegendModel({
  symbolsTitle: 'Lines & symbols',
  symbols: SYMBOLS.slice(0, symbols).map((s) => ({ label: s.short, shapes: swatchShapes(s.swatch) })),
  markers: Array.from({ length: categories }, (_, c) => ({ name: `Category ${c}`, color: '#aa3333', items: Array.from({ length: perCategory }, (_, i) => ({ mark, label: `Marker ${c}-${i}` })) })),
  ties: ties ? { title: 'Relationships', items: Array.from({ length: ties }, (_, i) => ({ ink: { strokes: [], fills: [], color: '#333' }, label: `Tie ${i}` })) } : undefined,
})
const MODELS = { tiny: model(3, 0, 0), demo: model(13, 7, 3, 2), big: model(13, 8, 6, 2) }

const PLACEMENTS: Placement[] = ['auto', 'left', 'right', 'top', 'bottom', 'corner']
const PAPER_LIST: Paper[] = ['A5', 'A4', 'A3', 'A2']
const meet = (a: number[], b: number[]) => a[0] < b[2] - 0.01 && b[0] < a[2] - 0.01 && a[1] < b[3] - 0.01 && b[1] < a[3] - 0.01

describe('the key is small and the chart keeps the room', () => {
  for (const [name, layout] of Object.entries(CHARTS) as [keyof typeof CHARTS, Layout][]) {
    for (const paper of PAPER_LIST) for (const orientation of ['portrait', 'landscape', 'auto'] as const) for (const mode of ['one', 'sheets'] as const) {
      it(`${name} on ${paper} ${orientation}, ${mode}: the key stays within its share, inside the page, off the chart`, () => {
        if (mode === 'sheets' && (paper === 'A5' || paper === 'A2')) return
        for (const placement of PLACEMENTS) {
          const r = planPrint({ layout, persons: new Map(), paper, mode, namePt: 8, model: MODELS[name], placement, legendSize: 'small', orientation, measure })
          const [W, H] = pageSize(paper, r.wide)
          const m = marginOf(paper)
          expect(r.plan.widthPt).toBe(W)
          if (orientation !== 'auto') expect(r.wide).toBe(orientation === 'landscape')
          expect(r.legend).not.toBeNull()
          if (!r.legend || !r.legendBox) continue
          // Small and subordinate: at most 15% of the sheet (12% asked for), text never under the floor.
          if (!r.squeezed) expect(r.share).toBeLessThanOrEqual(0.15)
          else expect(r.legend.size).toBeCloseTo(LEGEND_SIZES.small.floor, 5)
          expect(r.legend.size).toBeGreaterThanOrEqual(LEGEND_SIZES.small.floor - 1e-9)
          // Inside the page's margins.
          const b = r.legendBox
          expect(b.x).toBeGreaterThanOrEqual(m - 0.01); expect(b.y).toBeGreaterThanOrEqual(m - 0.01)
          expect(b.x + b.w).toBeLessThanOrEqual(W - m + 0.01); expect(b.y + b.h).toBeLessThanOrEqual(H - m + 0.01)
          // Every line of text lies inside the box.
          for (const op of r.legend.ops) if (op.k === 'text') { const t = opBox(op, measure); expect(t[2]).toBeLessThanOrEqual(r.legend.width + 0.01); expect(t[3]).toBeLessThanOrEqual(r.legend.height + 0.01) }
          // Chart area inside the page and, but for the corner, apart from the key.
          const a = r.plan.area
          expect(a.x).toBeGreaterThanOrEqual(m - 0.01); expect(a.x + a.w).toBeLessThanOrEqual(W - m + 0.01); expect(a.y + a.h).toBeLessThanOrEqual(H - m + 0.01)
          if (r.placement !== 'corner') expect(meet([a.x, a.y, a.x + a.w, a.y + a.h], [b.x, b.y, b.x + b.w, b.y + b.h])).toBe(false)
          else {
            // Over empty space: no card of the chart lies under the key.
            const s = r.plan.scale, sh = r.plan.sheets[0]
            for (const c of layout.cards.values()) {
              const cx = a.x + (c.x - sh.x0) * s, cy = a.y + (c.y - sh.y0) * s
              expect(meet([cx - 40 * s, cy, cx + 40 * s, cy + 100 * s], [b.x, b.y, b.x + b.w, b.y + b.h])).toBe(false)
            }
          }
          // Only what was given, and no counts.
          expect(r.legend.items).toBe(MODELS[name].blocks.reduce((n, x) => n + x.items.length, 0))
          expect(r.legend.ops.some((op) => op.k === 'text' && /^\d+$/.test(op.text))).toBe(false)
        }
      })
    }
  }

  it('the key of the demo on A3 is a few percent of the sheet, not half of it', () => {
    const r = planPrint({ layout: CHARTS.demo, persons: new Map(), paper: 'A3', mode: 'one', namePt: 8, model: MODELS.demo, placement: 'auto', legendSize: 'small', orientation: 'auto', measure })
    expect(r.share).toBeLessThan(0.08)
    expect(r.placement).not.toBe('corner')
  })
  it('the chart is scaled after the key takes its room: a smaller key leaves a larger chart, and none the largest', () => {
    const base = { layout: CHARTS.demo, persons: new Map(), paper: 'A4' as Paper, mode: 'one' as const, namePt: 8, model: MODELS.demo, orientation: 'landscape' as const, measure }
    const none = planPrint({ ...base, placement: 'none', legendSize: 'small' })
    const small = planPrint({ ...base, placement: 'bottom', legendSize: 'small' })
    const large = planPrint({ ...base, placement: 'bottom', legendSize: 'large' })
    expect(none.legend).toBeNull()
    expect(none.plan.scale).toBeGreaterThanOrEqual(small.plan.scale)
    expect(small.plan.scale).toBeGreaterThanOrEqual(large.plan.scale)
    expect(small.legend!.size).toBeLessThanOrEqual(large.legend!.size)
  })
  it('the text follows the chart\'s names, up to a ceiling', () => {
    const r = planPrint({ layout: CHARTS.tiny, persons: new Map(), paper: 'A4', mode: 'one', namePt: 8, model: MODELS.tiny, placement: 'auto', legendSize: 'small', orientation: 'auto', measure })
    expect(r.legend!.size).toBeLessThanOrEqual(LEGEND_SIZES.small.ceil)
    expect(r.legend!.size).toBeCloseTo(Math.min(LEGEND_SIZES.small.ceil, r.plan.namePt * LEGEND_SIZES.small.ratio), 1)
  })
  it('automatic picks the placement that leaves the chart the most room, and never the corner', () => {
    const base = { layout: CHARTS.big, persons: new Map(), paper: 'A2' as Paper, mode: 'one' as const, namePt: 8, model: MODELS.big, legendSize: 'small' as const, orientation: 'auto' as const, measure }
    const auto = planPrint({ ...base, placement: 'auto' })
    for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(auto.plan.scale).toBeGreaterThanOrEqual(planPrint({ ...base, placement: side }).plan.scale * 0.97)
    expect(auto.placement).not.toBe('corner')
  })
  it('without a model, or with none chosen, there is no key and no reserve', () => {
    const r = planPrint({ layout: CHARTS.demo, persons: new Map(), paper: 'A4', mode: 'one', namePt: 8, model: null, placement: 'auto', legendSize: 'small', orientation: 'auto', measure })
    expect(r.legend).toBeNull(); expect(r.legendBox).toBeNull()
    expect(r.plan.area.x).toBeCloseTo(marginOf('A4'))
  })
  it('spacing is the same scale on every paper: a margin of 5 steps, in proportion on small and large sheets', () => {
    expect(marginOf('A4') / 72 * 25.4).toBeCloseTo(10, 5)
    expect(marginOf('A5')).toBeLessThan(marginOf('A4'))
    expect(marginOf('A3')).toBeGreaterThan(marginOf('A4'))
    for (const p of Object.keys(PAPERS) as Paper[]) expect(marginOf(p)).toBeGreaterThan(0)
  })
  it('a picture puts the key beside the chart, above it, or over a free corner, and is as large as both', () => {
    const base = { layout: CHARTS.demo, persons: new Map(), model: MODELS.demo, legendSize: 'small' as const, measure }
    for (const placement of ['auto', 'left', 'right', 'top', 'bottom', 'corner'] as Placement[]) {
      const p = planPicture({ ...base, placement })
      expect(p.legend).not.toBeNull()
      const b = p.legendBox!
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(p.width + 0.01); expect(b.y + b.h).toBeLessThanOrEqual(p.height + 0.01)
      const c = { x: p.chartAt.x, y: p.chartAt.y, w: CHARTS.demo.bounds.w, h: CHARTS.demo.bounds.h }
      expect(c.x + c.w).toBeLessThanOrEqual(p.width + 0.01); expect(c.y + c.h).toBeLessThanOrEqual(p.height + 0.01)
      if (p.placement !== 'corner') expect(meet([c.x, c.y, c.x + c.w, c.y + c.h], [b.x, b.y, b.x + b.w, b.y + b.h])).toBe(false)
    }
  })
  it('automatically places the key beneath wide trees and to the right of tall trees', () => {
    for (const [w, h, side] of [[2000, 600, 'bottom'], [1200, 1000, 'bottom'], [600, 2000, 'right'], [1000, 1200, 'right']] as const) {
      const result = planPicture({ layout: chart(w, h, 2, 2), persons: new Map(), model: MODELS.tiny, placement: 'auto', legendSize: 'small', measure })
      expect(result.placement).toBe(side)
      const box = result.legendBox!
      if (side === 'bottom') expect(box.x + box.w / 2).toBeCloseTo(result.width / 2)
      else expect(box.y + box.h / 2).toBeCloseTo(result.height / 2)
    }
  })
  it('packs a long key into columns before it gets taller than the room, and in a strip into rows', () => {
    const long = model(13, 8, 8)
    const tall = packLegend(long, { size: 7, fit: 'height', limit: 300, measure })!
    expect(tall.height).toBeLessThanOrEqual(300); expect(tall.columns).toBeGreaterThan(1)
    const wide = packLegend(long, { size: 7, fit: 'width', limit: 500, measure })!
    expect(wide.width).toBeLessThanOrEqual(500)
    const one = packLegend(model(3, 0, 0), { size: 7, fit: 'height', limit: 400, measure })!
    expect(one.columns).toBe(1)
    expect(packLegend({ blocks: [] }, { size: 7, fit: 'height', limit: 100, measure })).toBeNull()
  })
  it('gives every group a heading when the key is long, a group of one row too, and none when it is short', () => {
    const texts = (m: LegendModel) => packLegend(m, { size: 8, fit: 'height', limit: 900, measure })!.ops.flatMap((op) => (op.k === 'text' ? [op.text] : []))
    expect(texts(model(3, 1, 2))).not.toContain('CATEGORY 0')
    expect(texts(model(13, 2, 2))).toContain('CATEGORY 0')
    expect(texts(model(13, 4, 1))).toEqual(expect.arrayContaining(['CATEGORY 0', 'CATEGORY 3']))
  })
})

describe('a group of the key never starts at the foot of a column', () => {
  it('keeps every heading with its first row, with long and short names at any height', () => {
    const long = 'A longer marker name that wraps onto two lines here'
    const orphans: string[] = []
    for (const groups of [2, 5, 13]) for (let limit = 80; limit <= 900; limit += 3) {
      const many: LegendModel = { blocks: Array.from({ length: groups }, (_, c) => ({ title: `Group ${c}`, items: Array.from({ length: 8 }, (_, i) => ({ label: (c + i) % 3 === 0 ? long : `Marker ${c}-${i}`, mark: { marker: mark } })) })) }
      const laid = packLegend(many, { size: 10, fit: 'height', limit, measure })!
      laid.ops.forEach((op, i) => {
        if (op.k !== 'text' || op.face !== 'bold') return
        const row = laid.ops.slice(i + 1).find((o) => o.k === 'marker')!
        // The row after a heading sits under it, not at the top of the next column.
        if (row.k === 'marker' && row.y <= op.y) orphans.push(`${groups} groups, ${limit}: ${op.text}`)
      })
    }
    expect(orphans).toEqual([])
  })
})
