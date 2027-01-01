// How a chart goes onto paper: one sheet at a readable size, or many sheets glued together with no card cut in two.
// Pure, so the numbers shown before printing are the ones the printer gets.
import { cardHeight, PRINT_PITCH } from './metrics'
import type { Layout } from './layout'
import type { Person } from '../types'

export type Paper = 'A5' | 'A4' | 'A3' | 'A2' | 'A1' | 'A0' | 'Letter' | 'Legal' | 'Tabloid'
const MM = 72 / 25.4
export const PAPERS: Record<Paper, [number, number]> = { A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8] }
/** One step of the spacing scale: 2 mm on A4, in proportion on other papers (never under 0.8 or over 1.5 of it). */
/** A paper by name, or any size in millimetres. */
export type PaperLike = Paper | readonly [number, number]
export const paperMm = (p: PaperLike): readonly [number, number] => (typeof p === 'string' ? PAPERS[p] : p)
/** What a custom size may be, in millimetres. */
export const CUSTOM_LIMITS = { min: 60, max: 1500 }
export const spacing = (paper: PaperLike) => 2 * MM * Math.max(0.8, Math.min(1.5, Math.min(...paperMm(paper)) / 210))
/** Margin presets in millimetres; "normal" is 5 steps of the spacing scale. */
export const MARGIN_PRESETS = { narrow: 6, normal: 0, wide: 16 } as const
export type MarginPreset = keyof typeof MARGIN_PRESETS
/** Under this a name on paper cannot be read comfortably, and under the second, hardly at all. */
export const COMFORT_PT = 7
export const MIN_PT = 5
/** A name at chart scale 1. */
const NAME_PX = 15
/** A little room for the plus-free portrait ring and a caption's edge. */
const CARD_HALF = PRINT_PITCH / 2 - 2
/** Room above the first row on a sheet: the markers at a portrait's shoulder reach 12 above the card. */
export const SHEET_AIR = 24

export interface Sheet { x0: number; y0: number; x1: number; y1: number; row: number; col: number }
/** A rectangle on the page, in points from its top left corner. */
export interface PageArea { x: number; y: number; w: number; h: number }
/** Room kept free around the chart, in points, for the key: its box and the gap to the chart are in it. */
export interface Reserve { left: number; right: number; top: number; bottom: number }
export const NO_RESERVE: Reserve = { left: 0, right: 0, top: 0, bottom: 0 }
export interface PrintPlan { widthPt: number; heightPt: number; scale: number; namePt: number; sheets: Sheet[]; cutsCard: boolean; marginPt: number
  /** Where the chart goes on every sheet: the page without its margins and without the room kept for the key. */ area: PageArea }

/** Wide paper for a wide chart; with a key beside it the chart has less of the width, so it must be wider still. */
export const pageWide = (layout: Layout, side = false) => layout.bounds.w * (side ? 1.2 : 1) >= layout.bounds.h
/** The margin of a paper, 5 steps of the spacing scale: 10 mm on A4. */
export const marginOf = (paper: PaperLike, preset: MarginPreset = 'normal') => (MARGIN_PRESETS[preset] ? MARGIN_PRESETS[preset] * MM : 5 * spacing(paper))
/** The space between the key and the chart, 2.5 steps: 5 mm on A4. */
export const gapOf = (paper: PaperLike) => 2.5 * spacing(paper)

/** A paper's size in points, turned the way that suits the content. */
export function pageSize(paper: PaperLike, wide: boolean): [number, number] {
  const [a, b] = [...paperMm(paper)].sort((p, q) => p - q)
  return wide ? [b * MM, a * MM] : [a * MM, b * MM]
}

const areaOf = (W: number, H: number, margin: number, r: Reserve): PageArea => ({ x: margin + r.left, y: margin + r.top, w: W - 2 * margin - r.left - r.right, h: H - 2 * margin - r.top - r.bottom })

/** Everything on one sheet, as large as it fits, in the middle of the room the key leaves. `wide` forces the turn of the paper. */
export function planOneSheet(layout: Layout, paper: PaperLike, o: { wide?: boolean; reserve?: Reserve; margin?: MarginPreset; title?: number; /** Exactly where the chart goes, when the caller has placed it. */ area?: PageArea } = {}): PrintPlan {
  const { x, y, w, h } = layout.bounds
  const reserve = o.reserve ?? NO_RESERVE
  const side = reserve.left + reserve.right > 0
  const [W, H] = pageSize(paper, o.wide ?? pageWide(layout, side))
  const marginPt = marginOf(paper, o.margin)
  const area = o.area ?? areaOf(W, H, marginPt, { ...reserve, top: reserve.top + (o.title ?? 0) })
  const scale = w && h ? Math.min(area.w / w, area.h / h, 1) : 1
  const pad = area.w / scale - w
  const padY = area.h / scale - h
  return { widthPt: W, heightPt: H, scale, namePt: NAME_PX * scale, marginPt, area, cutsCard: false, sheets: [{ x0: x - pad / 2, y0: y - padY / 2, x1: x + w + pad / 2, y1: y + h + padY / 2, row: 0, col: 0 }] }
}

/** Under this share of a sheet, a cut wastes too much paper: better to take fewer generations on one strip. */
const WORTH_FILLING = 0.45

interface Box { x0: number; x1: number; y0: number; y1: number }

/**
 * Names at this size on small sheets. A vertical cut must pass between people in every generation on the strip, and
 * those gaps rarely line up, so a strip takes as many generations as can still be cut well. With one generation there
 * is always a gap. The plan says so if a card still has to be cut, when a sheet is smaller than a card.
 */
export function planSheets(layout: Layout, persons: Map<string, Person>, paper: PaperLike, namePt: number, o: { wide?: boolean; reserve?: Reserve; margin?: MarginPreset; title?: number } = {}): PrintPlan {
  const reserve = o.reserve ?? NO_RESERVE
  const [W, H] = pageSize(paper, o.wide ?? pageWide(layout, reserve.left + reserve.right > 0))
  const marginPt = marginOf(paper, o.margin)
  const area = areaOf(W, H, marginPt, { ...reserve, top: reserve.top + (o.title ?? 0) })
  const scale = namePt / NAME_PX
  const winW = area.w / scale, winH = area.h / scale
  const cards: (Box & { y: number })[] = [...layout.cards.values()].map((c) => ({ y: c.y, x0: c.x - CARD_HALF, x1: c.x + CARD_HALF, y0: c.y - SHEET_AIR, y1: c.y + cardHeight(persons.get(c.id), true) }))
  for (const row of layout.rowYears ?? []) cards.push({ x0: row.x - 58, x1: row.x + 56, y: row.top, y0: row.top, y1: row.bottom })
  const rows = [...new Set(cards.map((c) => c.y))].sort((p, q) => p - q).map((y) => cards.filter((c) => c.y === y))
  const { x, w } = layout.bounds
  const right = x + w + 4

  /** The cuts across one strip: the furthest place on each sheet that goes through nobody. */
  const cutsFor = (strip: Box[]) => {
    const spans = strip.map((c) => [c.x0, c.x1] as const).sort((p, q) => p[0] - q[0])
    const out: { from: number; to: number; forced: boolean; thin: boolean }[] = []
    let from = x - 4
    while (from < right) {
      if (from + winW >= right) {
        out.push({ from, to: right, forced: false, thin: false })
        break
      }
      let at = from + winW
      for (;;) {
        const hit = spans.find(([a, b]) => a < at && at < b)
        if (!hit) break
        at = hit[0]
      }
      const forced = at <= from + 1
      if (forced) at = from + winW
      out.push({ from, to: at, forced, thin: at - from < winW * WORTH_FILLING })
      from = at
    }
    return out
  }

  const sheets: Sheet[] = []
  let cutsCard = false
  let r = 0
  let row = 0
  while (r < rows.length) {
    const top = Math.min(...rows[r].map((c) => c.y0))
    // As many generations as fit the sheet's height...
    let fit = 1
    while (r + fit < rows.length && Math.max(...rows[r + fit].map((c) => c.y1)) - top <= winH) fit++
    // ...and then as many of those as can be cut well.
    let take = fit
    let cuts = cutsFor(rows.slice(r, r + take).flat())
    while (take > 1 && cuts.some((c) => c.forced || c.thin)) {
      take--
      cuts = cutsFor(rows.slice(r, r + take).flat())
    }
    const strip = rows.slice(r, r + take).flat()
    const stripBottom = r + take < rows.length ? Math.min(...rows[r + take].map((c) => c.y0)) : Math.max(...strip.map((c) => c.y1)) + 1
    const bottom = Math.min(top + winH, stripBottom)
    if (Math.max(...strip.map((c) => c.y1)) - top > winH || cuts.some((c) => c.forced)) cutsCard = true
    cuts.forEach((c, col) => sheets.push({ x0: c.from, x1: c.to, y0: top, y1: bottom, row, col }))
    r += take
    row++
  }
  // A sheet with nobody and no line on it would only waste paper.
  const overlaps = (b: readonly [number, number, number, number], s: Sheet) => b[2] > s.x0 && b[0] < s.x1 && b[3] > s.y0 && b[1] < s.y1
  const used = sheets.filter((s) => cards.some((c) => c.x1 > s.x0 && c.x0 < s.x1 && c.y1 > s.y0 && c.y0 < s.y1) || layout.edges.some((e) => overlaps(e.box, s)) || layout.unions.some((u) => overlaps(u.box, s)))
  return { widthPt: W, heightPt: H, scale, namePt, marginPt, area, cutsCard, sheets: used }
}

export const readability = (namePt: number) => (namePt < MIN_PT ? 'tiny' : namePt < COMFORT_PT ? 'small' : 'good')
