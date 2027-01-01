// The picture of the chart must stay within what browsers will draw, phones included, and be sharp when it can.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PDFPage } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { chartToPng, encodeChartCanvas, imagePixels, imageScale } from '../lib/chart-image'
import { markPill, PILL, pillOf, type PrintMark } from '../lib/chart-style'
import { tieKinds } from '../lib/genogram-ties'
import { AVATAR_CY, layoutFamily } from '../lib/graph/layout'
import { planOneSheet } from '../lib/graph/print-plan'
import { packLegend, printLegendModel } from '../lib/legend-layout'
import { chartToPdf } from '../lib/print-chart'
import type { Person } from '../lib/types'
import { layoutTies, tieSwatch } from '../lib/graph/ties'

// The size the app itself computes for the picture, margins, header and footer included.
const pixels = (w: number, h: number) => { const p = imagePixels(w, h); return { s: p.scale, w: p.w, h: p.h } }

describe('the size of the chart picture', () => {
  it('a small branch is drawn three times larger, so the years stay sharp when zoomed', () => {
    expect(imageScale(900, 600)).toBe(3)
  })
  it('a large family is shrunk under the canvas limits of a phone, and never below its own size', () => {
    // The 3000 × 1500 chart is large enough to be scaled down and small enough that a scale above 1
    // still fits: it is the case where the limits have to be enforced.
    for (const [w, h] of [[3000, 1500], [6000, 2500], [20_000, 900], [60_000, 60_000]]) {
      const p = pixels(w, h)
      expect(p.s).toBeGreaterThanOrEqual(1)
      if (p.s === 1) continue
      expect(p.w * p.h).toBeLessThanOrEqual(16_000_001)
      expect(Math.max(p.w, p.h)).toBeLessThanOrEqual(16_384.5)
    }
    expect(pixels(3000, 1500).s).toBeGreaterThan(1)
    // Beyond what any scale can fit is left at its own size, not shrunk below 1×.
    expect(pixels(60_000, 60_000).s).toBe(1)
  })
})

describe('the image encoder and real file format', () => {
  it('uses the browser-reported MIME and extension when a requested format is unsupported', async () => {
    const png = new Blob(['png'], { type: 'image/png' })
    let requested = '', quality = -1
    const toBlob = vi.fn((done: (blob: Blob) => void, type?: string, q?: number) => { requested = type ?? ''; quality = q ?? -1; done(png) })
    const result = await encodeChartCanvas({ toBlob } as unknown as HTMLCanvasElement, 'webp', 0.8)
    expect(result).toEqual({ blob: png, mime: 'image/png', extension: 'png' })
    expect(requested).toBe('image/webp')
    expect(quality).toBe(0.8)
  })

  it.each([
    ['image/jpeg', 'jpg'], ['image/webp', 'webp'], ['image/png', 'png'],
  ] as const)('returns %s with matching .%s extension', async (mime, extension) => {
    const blob = new Blob(['encoded'], { type: mime })
    const result = await encodeChartCanvas({ toBlob: (done: (blob: Blob) => void) => done(blob) } as unknown as HTMLCanvasElement, extension === 'jpg' ? 'jpeg' : extension)
    expect(result).toEqual({ blob, mime, extension })
  })

  it('does not claim a format when the browser returns an unrecognized MIME', async () => {
    await expect(encodeChartCanvas({ toBlob: (done: (blob: Blob) => void) => done(new Blob(['?'], { type: 'application/octet-stream' })) } as unknown as HTMLCanvasElement, 'webp')).rejects.toThrow('unsupported-image-format')
  })
})

it('paints relationship rails, dash patterns and arrowheads into the PNG and its legend', async () => {
  class Path { d: string; constructor(d: string) { this.d = d } }
  const stroke = vi.fn(), fill = vi.fn(), setLineDash = vi.fn(), fillText = vi.fn()
  const noop = () => {}
  const ctx = { stroke, fill, setLineDash, fillText, beginPath: noop, moveTo: noop, lineTo: noop, fillRect: noop, scale: noop, setTransform: noop, translate: noop, save: noop, restore: noop, measureText: (text: string) => ({ width: text.length * 7 }) }
  const png = new Blob(['picture'], { type: 'image/png' })
  const canvas = { getContext: () => ctx, toBlob: (done: (blob: Blob) => void) => done(png) }
  const kinds = new Map(tieKinds([]).map((k) => [k.id, k]))
  const layout = layoutFamily({ persons: [], parentChild: [], unions: [] }, { print: true })
  layout.cards = new Map([['a', { id: 'a', x: 0, y: 80 }], ['b', { id: 'b', x: 160, y: 80 }]])
  const [close, support] = layoutTies(layout, [
    { id: 'close', kind: 'close', aId: 'a', bId: 'b', direction: 'mutual' },
    { id: 'support', kind: 'emotional-support', aId: 'a', bId: 'b', direction: 'forward' },
  ], kinds, { print: true })
  const color = '#2c6b6b', swatch = tieSwatch(support.kind.line, 'forward')
  vi.stubGlobal('Path2D', Path)
  vi.stubGlobal('FontFace', class { load() { return Promise.resolve(this) } })
  vi.stubGlobal('document', { createElement: () => canvas, fonts: { add: noop } })
  try {
    expect(await chartToPng({ layout, persons: [], title: 'Family', subtitle: '', hiddenLabel: '', madeWith: 'Сделано в Folkbranch',
      ties: [{ ...close, color }, { ...support, color }],
      plan: { width: 700, height: 400, chartAt: { x: 270, y: 0 }, placement: 'left', legendBox: { x: 0, y: 0, w: 230, h: 100 }, legend: packLegend(printLegendModel({ symbolsTitle: 'Lines', symbols: [], markers: [], ties: { title: 'Relationships', items: [{ ink: { ...swatch, color }, label: 'Emotional support' }] } }), { size: 12, fit: 'height', limit: 400, measure: (text: string) => text.length * 7 }) },
    })).toBe(png)
    // The whole line in the reader's language, held to the picture's width; never the bare name.
    expect(fillText).toHaveBeenCalledWith('Сделано в Folkbranch', expect.any(Number), expect.any(Number), expect.any(Number))
    expect(fillText.mock.calls.some(([text]) => text === 'Folkbranch')).toBe(false)
    expect(close.strokes).toHaveLength(2)
    for (const { d } of [...close.strokes, ...support.strokes, ...swatch.strokes]) expect(stroke).toHaveBeenCalledWith(new Path(d))
    expect(setLineDash.mock.calls.filter(([dash]) => dash.length)).toEqual([[[7, 4]], [[7, 4]]])
    expect(support.fills).toHaveLength(1)
    for (const d of [...support.fills, ...swatch.fills]) expect(fill).toHaveBeenCalledWith(new Path(d))
    expect(fillText).toHaveBeenCalledWith('Emotional support', expect.any(Number), expect.any(Number))
  } finally {
    vi.unstubAllGlobals()
  }
})

const mark = (bg: string): PrintMark => ({ paths: ['M4 4h16'], fg: '#333333', bg, border: '#999999' })

describe('the markers on a printed card are the one pill the screen shows', () => {
  it('sits where globals.css puts .pcard .geno-mark, with the discs overlapping and the count after them', () => {
    const one = markPill(1)
    // 19 px right of the portrait's centre, 12 px above the card's top, 24 px high and fully rounded.
    expect([one.x, one.y + AVATAR_CY, one.h, one.r]).toEqual([19, -12, 24, 12])
    // A single marker: 1 px of padding inside a 1 px border on each side of a 20 px disc.
    expect(one.w).toBe(PILL.pad + 2 * PILL.dot + PILL.pad)
    const three = markPill(3, 9)
    expect(three.discs.map((d) => d.cx - three.x)).toEqual([12, 26, 40])
    expect(three.discs.every((d) => d.cy === three.y + three.h / 2)).toBe(true)
    // The third disc ends 50 px in: the 2 px before the first and three 20 px discs 14 px apart.
    expect(three.count).toEqual({ x: 19 + 50 + PILL.gap, cy: three.y + 12, w: 9 })
    expect(three.w).toBe(50 + PILL.gap + 9 + PILL.end)
  })
  it('holds three markers and, when a card has more, how many it has in all', () => {
    expect(pillOf({ shown: [mark('#a'), mark('#b')], more: 0 })).toEqual({ shown: [mark('#a'), mark('#b')], count: null })
    const five = pillOf({ shown: [mark('#a'), mark('#b'), mark('#c')], more: 2 })
    expect([five.shown.length, five.count]).toEqual([3, '5'])
  })
  it('draws one pill per card into the PNG: three discs and the total, not separate badges', async () => {
    const arc = vi.fn(), fillText = vi.fn(), noop = () => {}
    const calls = { arc, fillText, measureText: (text: string) => ({ width: text.length * 7 }) }
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in calls ? calls[k as keyof typeof calls] : k in t ? t[k] : noop),
      set: (t, k: string, v) => { t[k] = v; return true },
    })
    const png = new Blob(['picture'], { type: 'image/png' })
    const canvas = { getContext: () => ctx, toBlob: (done: (blob: Blob) => void) => done(png) }
    const layout = layoutFamily({ persons: [], parentChild: [], unions: [] }, { print: true })
    layout.cards = new Map([['a', { id: 'a', x: 0, y: 80 }], ['b', { id: 'b', x: 200, y: 80 }]])
    const persons = [{ id: 'a', sex: 'F', hidden: true }, { id: 'b', sex: 'M', hidden: true }] as unknown as Person[]
    const byPerson = new Map([
      ['a', { shown: [mark('#aa0000'), mark('#00aa00'), mark('#0000aa')], more: 2 }],
      ['b', { shown: [mark('#aa0000')], more: 0 }],
    ])
    vi.stubGlobal('Path2D', class { d: string; constructor(d: string) { this.d = d } })
    vi.stubGlobal('FontFace', class { load() { return Promise.resolve(this) } })
    vi.stubGlobal('document', { createElement: () => canvas, fonts: { add: noop } })
    try {
      await chartToPng({ layout, persons, title: 'Family', subtitle: '', hiddenLabel: 'Hidden', madeWith: '', marks: { byPerson, legend: null } })
      const discs = arc.mock.calls.filter(([, , r]) => r === PILL.dot)
      const cy = 80 + AVATAR_CY
      expect(discs.map(([x, y]) => [x, y])).toEqual([
        ...markPill(3, 7).discs.map((d) => [d.cx, cy + d.cy]),
        ...markPill(1).discs.map((d) => [200 + d.cx, cy + d.cy]),
      ])
      // The stadium's two ends, once per card.
      expect(arc.mock.calls.filter(([, , r]) => r === PILL.h / 2 - 0.5)).toHaveLength(4)
      expect(fillText).toHaveBeenCalledWith('5', markPill(3, 7).count!.x, expect.any(Number))
      expect(fillText.mock.calls.filter(([text]) => /^\d+$/.test(text))).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('draws the same pill into the PDF, whole on the card\'s sheet', async () => {
    const persons = [{ id: 'a', sex: 'F', hidden: true }, { id: 'b', sex: 'M', hidden: true }] as unknown as Person[]
    const layout = layoutFamily({ persons, parentChild: [], unions: [] }, { print: true })
    const plan = planOneSheet(layout, 'A4')
    const byPerson = new Map([
      ['a', { shown: [mark('#aa0000'), mark('#00aa00'), mark('#0000aa')], more: 2 }],
      ['b', { shown: [mark('#aa0000')], more: 0 }],
    ])
    const circle = vi.spyOn(PDFPage.prototype, 'drawCircle')
    const text = vi.spyOn(PDFPage.prototype, 'drawText')
    vi.stubGlobal('fetch', async (url: string) => {
      const bytes = await readFile(join(process.cwd(), 'public', url))
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
    })
    try {
      await chartToPdf({ layout, persons, plan, title: 'Family', sheetLabel: () => '', hiddenLabel: 'Hidden', marks: { byPerson, legend: null } })
      const s = plan.scale
      const discs = circle.mock.calls.map(([o = {}]) => o).filter((o) => Math.abs((o.size ?? 0) - PILL.dot * s) < 1e-9)
      expect(discs).toHaveLength(4)
      for (const c of layout.cards.values()) {
        const x = plan.marginPt + (c.x - plan.sheets[0].x0) * s, y = plan.heightPt - plan.marginPt - (c.y + AVATAR_CY - plan.sheets[0].y0) * s
        const at = markPill(c.id === 'a' ? 3 : 1).discs.map((d) => [x + d.cx * s, y - d.cy * s])
        for (const [dx, dy] of at) expect(discs.some((o) => Math.abs(o.x! - dx) < 1e-6 && Math.abs(o.y! - dy) < 1e-6)).toBe(true)
      }
      expect(text.mock.calls.filter(([t]) => /^\d+$/.test(t)).map(([t]) => t)).toEqual(['5'])
    } finally {
      circle.mockRestore()
      text.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})

describe('a marker with an uploaded picture and a relationship line are in the printed chart', () => {
  // The picture lib/print-marks.ts redrew square from the uploaded icon, as a canvas that can say its PNG.
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const picture = { toDataURL: () => PNG } as unknown as HTMLCanvasElement
  const pictured: PrintMark = { paths: [], fg: '#333333', bg: '#ffffff', border: '#999999', image: PNG, picture }
  const kinds = new Map(tieKinds([]).map((k) => [k.id, k]))
  const base = () => {
    const persons = [{ id: 'a', sex: 'F', hidden: true }, { id: 'b', sex: 'M', hidden: true }] as unknown as Person[]
    const layout = layoutFamily({ persons, parentChild: [], unions: [] }, { print: true })
    const [line] = layoutTies(layout, [{ id: 't', kind: 'emotional-support', aId: 'a', bId: 'b', direction: 'forward' }], kinds, { print: true })
    return { persons, layout, tie: { ...line, color: '#2c6b6b' } }
  }

  it('the PNG draws the uploaded picture in the badge, and the line', async () => {
    const drawImage = vi.fn(), stroke = vi.fn(), noop = () => {}
    const calls = { drawImage, stroke, measureText: (text: string) => ({ width: text.length * 7 }) }
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in calls ? calls[k as keyof typeof calls] : k in t ? t[k] : noop),
      set: (t, k: string, v) => { t[k] = v; return true },
    })
    const png = new Blob(['picture'], { type: 'image/png' })
    const canvas = { getContext: () => ctx, toBlob: (done: (blob: Blob) => void) => done(png) }
    const { persons, layout, tie } = base()
    vi.stubGlobal('Path2D', class { d: string; constructor(d: string) { this.d = d } })
    vi.stubGlobal('FontFace', class { load() { return Promise.resolve(this) } })
    vi.stubGlobal('document', { createElement: () => canvas, fonts: { add: noop } })
    try {
      const run = (withThem: boolean) => chartToPng({ layout, persons, title: 'Family', subtitle: '', hiddenLabel: 'Hidden', madeWith: '', ...(withThem ? { marks: { byPerson: new Map([['a', { shown: [pictured], more: 0 }]]), legend: null }, ties: [tie] } : {}) })
      await run(false)
      const plainImages = drawImage.mock.calls.length, plainStrokes = stroke.mock.calls.length
      drawImage.mockClear(); stroke.mockClear()
      await run(true)
      expect(drawImage.mock.calls.filter(([img]) => img === picture)).toHaveLength(1)
      expect(drawImage.mock.calls.length).toBe(plainImages + 1)
      expect(stroke.mock.calls.length).toBeGreaterThan(plainStrokes)
      expect(tie.strokes.length).toBeGreaterThan(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('the PDF embeds the uploaded picture once and draws the line\'s shapes', async () => {
    const { persons, layout, tie } = base()
    const plan = planOneSheet(layout, 'A4')
    const image = vi.spyOn(PDFPage.prototype, 'drawImage')
    const path = vi.spyOn(PDFPage.prototype, 'drawSvgPath')
    vi.stubGlobal('fetch', async (url: string) => {
      const bytes = await readFile(join(process.cwd(), 'public', url))
      return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
    })
    try {
      const byPerson = new Map([['a', { shown: [pictured, pictured], more: 0 }]])
      await chartToPdf({ layout, persons, plan, title: 'Family', sheetLabel: () => '', hiddenLabel: 'Hidden', marks: { byPerson, legend: null }, ties: [tie] })
      expect(image).toHaveBeenCalledTimes(2)
      const drawn = path.mock.calls.map(([d]) => d)
      for (const { d } of tie.strokes) expect(drawn).toContain(d)
    } finally {
      image.mockRestore()
      path.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})
