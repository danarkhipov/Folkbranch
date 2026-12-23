// The key of a printed chart or picture, laid out once as a list of things to draw. The preview in the dialog, the PDF and
// the PNG each draw that list with their own pen, so what the preview shows is what is printed. Pure: the text is
// measured by a function the caller gives, which is the real font in the browser and a plain count in a test.
//
// The key is a small boxed block that shrinks to its content: short labels, no counts, one line a row, rows in reading
// order grouped by kind, flowing top-down and then into further columns (see docs/PRINT-LEGEND.md).
import { wrapText, type PrintMark } from './chart-style'
import { SWATCH_W, type Shape } from './legend-symbols'

/** What a row shows beside its words: shapes in a swatch box, or a marker's disc and icon. */
export type LegendMark = { shapes: Shape[]; scale?: number; /** Where the shapes' own origin sits, when it is not their middle. */ origin?: [number, number] } | { marker: PrintMark }
export interface LegendItem { label: string; mark: LegendMark }
export interface LegendBlock { title: string; color?: string; items: LegendItem[] }
export interface LegendModel { blocks: LegendBlock[] }

/** Faces the legend writes in. */
export type Face = 'serif' | 'sans' | 'bold'
export type LegendOp =
  | { k: 'box'; x: number; y: number; w: number; h: number; r: number }
  | { k: 'text'; x: number; y: number; text: string; size: number; face: Face; color: 'ink' | 'soft' | 'accent' | 'faint' }
  | { k: 'dot'; x: number; y: number; r: number; color: string }
  | { k: 'shapes'; x: number; y: number; shapes: Shape[]; scale: number; origin: [number, number] }
  | { k: 'marker'; x: number; y: number; r: number; mark: PrintMark }

export interface LaidOutLegend { ops: LegendOp[]; width: number; height: number; size: number; columns: number; items: number }
export type Measure = (text: string, size: number, face: Face) => number

/** A key with more rows than this gets a small heading per group. */
export const HEADINGS_OVER = 12

type Atom = { head: true; block: LegendBlock; h: number; w: number } | { head: false; item: LegendItem; lines: string[]; h: number; w: number }

/**
 * The key at text size `size`, in the unit `size` is in. `fit` says which way it is squeezed: 'height' (a column at the
 * side: as few columns as keep it within `limit` tall), 'width' (a strip: as few rows as keep it within `limit` wide).
 */
export function packLegend(model: LegendModel, o: { size: number; fit: 'height' | 'width'; limit: number; measure: Measure }): LaidOutLegend | null {
  const { size, measure } = o
  const blocks = model.blocks.filter((b) => b.items.length)
  const total = blocks.reduce((n, b) => n + b.items.length, 0)
  if (!total) return null
  const pad = size * 0.65, colGap = size * 1.3, markW = Math.max(SWATCH_W * size / 12, size * 2.3), gap = size * 0.5
  const lineH = size * 1.15, rowMin = size * 1.4, headH = size * 1.35, between = size * 0.4
  const headings = total > HEADINGS_OVER
  const maxText = size * 13
  const atoms = new Map<LegendBlock, Atom[]>()
  for (const b of blocks) {
    const list: Atom[] = []
    // A group of one row has its heading too: without it the row read as part of the group above.
    if (headings && b.title) list.push({ head: true, block: b, h: headH, w: measure(b.title.toUpperCase(), size * 0.78, 'bold') + (b.color ? size * 0.9 : 0) })
    for (const item of b.items) {
      const lines = wrapText(item.label, maxText, (s) => measure(s, size, 'sans'))
      list.push({ head: false, item, lines: lines.length ? lines : [''], h: Math.max(rowMin, lines.length * lineH + size * 0.35), w: markW + gap + Math.max(...(lines.length ? lines : ['']).map((l) => measure(l, size, 'sans'))) })
    }
    atoms.set(b, list)
  }
  type Col = { atoms: { atom: Atom; y: number; block: LegendBlock }[]; w: number; h: number }
  const pack = (limit: number) => {
    const cols: Col[] = []
    let col: Col = { atoms: [], w: 0, h: 0 }
    const next = () => { if (col.atoms.length) { cols.push(col); col = { atoms: [], w: 0, h: 0 } } }
    blocks.forEach((b, bi) => {
      const list = atoms.get(b)!
      const need = list.reduce((n, a) => n + a.h, 0)
      const lead = col.atoms.length && bi ? between : 0
      if (col.h + lead + need > limit && need <= limit) next()
      list.forEach((a, i) => {
        // A heading goes where its first row fits under it, the space above the group counted.
        const ahead = a.head ? a.h + (list[i + 1]?.h ?? 0) : a.h
        if (col.atoms.length && col.h + (i === 0 ? between : 0) + ahead > limit) next()
        const gapBefore = i === 0 && col.atoms.length ? between : 0
        col.atoms.push({ atom: a, y: col.h + gapBefore, block: b })
        col.h += gapBefore + a.h
        col.w = Math.max(col.w, a.w)
      })
    })
    next()
    const w = 2 * pad + cols.reduce((n, c) => n + c.w, 0) + (cols.length - 1) * colGap
    const h = 2 * pad + Math.max(...cols.map((c) => c.h))
    return { cols, w, h }
  }
  const everything = [...atoms.values()].flat().reduce((n, a) => n + a.h, 0) + blocks.length * between
  const limits = new Set<number>([everything])
  for (let k = 1; k <= total + blocks.length; k++) limits.add(k * rowMin)
  const tries = [...limits].map(pack)
  const fits = tries.filter((t) => (o.fit === 'height' ? t.h <= o.limit : t.w <= o.limit))
  // A strip is a block, not a line: no wider than seven times its height.
  const shaped = o.fit === 'width' ? fits.filter((t) => t.w / t.h <= 7) : fits
  const pool = shaped.length ? shaped : fits
  const key = (t: (typeof tries)[number]) => (o.fit === 'height' ? (fits.length ? [t.cols.length, t.h] : [t.h, t.cols.length]) : (fits.length ? [t.h, t.w] : [t.w, t.h]))
  const best = (pool.length ? pool : tries).reduce((a, b) => { const [x, y] = [key(a), key(b)]; return y[0] < x[0] || (y[0] === x[0] && y[1] < x[1]) ? b : a })
  const ops: LegendOp[] = [{ k: 'box', x: 0, y: 0, w: best.w, h: best.h, r: size * 0.6 }]
  let x = pad
  for (const c of best.cols) {
    for (const { atom, y, block } of c.atoms) {
      const top = pad + y
      if (atom.head) {
        if (block.color) ops.push({ k: 'dot', x: x + size * 0.28, y: top + atom.h * 0.55, r: size * 0.26, color: block.color })
        ops.push({ k: 'text', x: x + (block.color ? size * 0.9 : 0), y: top + atom.h * 0.55 + size * 0.28, text: block.title.toUpperCase(), size: size * 0.78, face: 'bold', color: 'soft' })
        continue
      }
      const mid = top + atom.h / 2, m = atom.item.mark
      if ('marker' in m) ops.push({ k: 'marker', x: x + markW / 2, y: mid, r: size * 0.7, mark: m.marker })
      else ops.push({ k: 'shapes', x: x + markW / 2, y: mid, shapes: m.shapes, scale: (size / 12) * (m.scale ?? 1), origin: m.origin ?? [0, 0] })
      const first = mid - (atom.lines.length * lineH) / 2
      atom.lines.forEach((line, i) => ops.push({ k: 'text', x: x + markW + gap, y: first + i * lineH + size * 0.92, text: line, size, face: 'sans', color: 'ink' }))
    }
    x += c.w + colGap
  }
  return { ops, width: best.w, height: best.h, size, columns: best.cols.length, items: total }
}

/** The box an op takes, for tests and for keeping the legend off the chart. */
export function opBox(op: LegendOp, measure: Measure): [number, number, number, number] {
  if (op.k === 'box') return [op.x, op.y, op.x + op.w, op.y + op.h]
  if (op.k === 'text') { const w = measure(op.text, op.size, op.face); return [op.x, op.y - op.size * 0.8, op.x + w, op.y + op.size * 0.25] }
  if (op.k === 'dot' || op.k === 'marker') return [op.x - op.r, op.y - op.r, op.x + op.r, op.y + op.r]
  const w = (SWATCH_W / 2) * op.scale, h = 9 * op.scale
  return [op.x - w, op.y - h, op.x + w, op.y + h]
}

/**
 * The model of a printed key, from what the page holds: its symbols (in a word or two), the markers by category, the
 * relationship lines. No counts: they belong on the screen.
 */
export function printLegendModel(o: {
  symbolsTitle: string
  symbols: { label: string; shapes: Shape[] }[]
  markers: { name: string; color: string; items: { mark: PrintMark; label: string }[] }[]
  ties: { title: string; items: { ink: { strokes: { d: string; dash?: number[]; width: number }[]; fills: string[]; color: string }; label: string }[] } | undefined
}): LegendModel {
  return {
    blocks: [
      { title: o.symbolsTitle, items: o.symbols.map((s) => ({ label: s.label, mark: { shapes: s.shapes } })) },
      ...o.markers.map((g) => ({ title: g.name, color: g.color, items: g.items.map((i) => ({ label: i.label, mark: { marker: i.mark } })) })),
      ...(o.ties ? [{ title: o.ties.title, items: o.ties.items.map(({ ink, label }) => ({ label, mark: { shapes: [...ink.strokes.map(({ d, dash, width }): Shape => ({ d, stroke: ink.color, width, dash })), ...ink.fills.map((d): Shape => ({ d, fill: ink.color }))], scale: 0.5, origin: [28, 10] as [number, number] } })) }] : []),
    ],
  }
}

/** A rounded rectangle as SVG path data, for the box round the key. */
export const boxPath = (x: number, y: number, w: number, h: number, r: number) => `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
/** The key's box: a light ground and a thin border. */
export const KEY_BOX = { fill: '#fcfaf5', stroke: '#c9c0ae' }
