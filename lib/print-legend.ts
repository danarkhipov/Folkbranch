// Where the key goes on a printed page and how large it is, with the chart scaled AFTER the key's real size is taken
// from the page. Pure: the preview, the PDF and the tests all ask this one function. The rules and their sources are in
// docs/PRINT-LEGEND.md.
import { cardHeight } from './graph/metrics'
import type { Layout } from './graph/layout'
import { gapOf, marginOf, NO_RESERVE, pageSize, planOneSheet, planSheets, spacing, type MarginPreset, type PageArea, type PaperLike, type PrintPlan, type Reserve } from './graph/print-plan'
import { packLegend, type LaidOutLegend, type LegendModel, type Measure } from './legend-layout'
import type { Person } from './types'

export type Side = 'left' | 'right' | 'top' | 'bottom' | 'corner'
export type Placement = 'auto' | 'none' | Side
export type LegendSize = 'small' | 'medium' | 'large'
export type Orientation = 'auto' | 'portrait' | 'landscape'
export type Corner = 'tl' | 'tr' | 'bl' | 'br'

/** The key's text against the chart's names, its floor and ceiling in points, and the share of the sheet it may take. */
export const LEGEND_SIZES: Record<LegendSize, { ratio: number; floor: number; ceil: number; share: number }> = {
  small: { ratio: 0.9, floor: 5.5, ceil: 8, share: 0.12 },
  medium: { ratio: 1.1, floor: 6.5, ceil: 9.5, share: 0.15 },
  large: { ratio: 1.35, floor: 7.5, ceil: 11, share: 0.18 },
}

export interface PrintLayoutInput {
  layout: Layout
  persons: Map<string, Person>
  paper: PaperLike
  mode: 'one' | 'sheets'
  /** A margin preset; the paper's own (10 mm on A4) when left out. */
  margin?: MarginPreset
  /** Room for the title block (family, people, date) at the top of the page, 0 for none. */
  title?: number
  /** Name size on paper chosen for taped sheets. */
  namePt: number
  model: LegendModel | null
  placement: Placement
  legendSize: LegendSize
  orientation: Orientation
  measure: Measure
  /** Other things the chart draws that a corner key must not cover (relationship lines), in chart units. */
  obstacles?: readonly [number, number, number, number][]
}

export interface PrintLayout {
  plan: PrintPlan
  wide: boolean
  legend: LaidOutLegend | null
  /** The key's box on the page, in points from the page's top left corner. */
  legendBox: PageArea | null
  placement: Side | 'none'
  corner?: Corner
  /** The key's share of the sheet, 0 to 1. */
  share: number
  /** The key had to go under the size it should have, to stay within its share. */
  squeezed: boolean
  /** Whether some corner of the chart is free for a key of the smallest kind. */
  cornerFree: boolean
}

const CORNERS: Corner[] = ['tl', 'tr', 'bl', 'br']
const SIDES: Side[] = ['left', 'right', 'bottom', 'top']
type Box = readonly [number, number, number, number]

/** A corner of the chart's area where a box `w` × `h` points lies on nothing the chart draws. */
export function freeCorner(o: { layout: Layout; persons: Map<string, Person>; plan: PrintPlan; w: number; h: number; obstacles: readonly Box[]; gap: number }): { corner: Corner; box: PageArea } | null {
  const { plan, layout } = o, s = plan.scale, sheet = plan.sheets[0], area = plan.area
  if (!sheet) return null
  const pad = o.gap / s
  const cards: Box[] = [...layout.cards.values()].map((c) => [c.x - 52, c.y - 12, c.x + 52, c.y + cardHeight(o.persons.get(c.id), true)])
  const busy = [...cards, ...layout.edges.map((e) => e.box), ...layout.unions.map((u) => u.box), ...o.obstacles]
  for (const corner of CORNERS) {
    const box: PageArea = { x: corner[1] === 'l' ? area.x : area.x + area.w - o.w, y: corner[0] === 't' ? area.y : area.y + area.h - o.h, w: o.w, h: o.h }
    const x0 = sheet.x0 + (box.x - area.x) / s - pad, y0 = sheet.y0 + (box.y - area.y) / s - pad, x1 = x0 + box.w / s + 2 * pad, y1 = y0 + box.h / s + 2 * pad
    if (!busy.some((b) => b[2] > x0 && b[0] < x1 && b[3] > y0 && b[1] < y1)) return { corner, box }
  }
  return null
}

const reserveOf = (side: Side, laid: LaidOutLegend, gap: number): Reserve => {
  if (side === 'left') return { ...NO_RESERVE, left: laid.width + gap }
  if (side === 'right') return { ...NO_RESERVE, right: laid.width + gap }
  if (side === 'top') return { ...NO_RESERVE, top: laid.height + gap }
  if (side === 'bottom') return { ...NO_RESERVE, bottom: laid.height + gap }
  return NO_RESERVE
}

export function planPrint(i: PrintLayoutInput): PrintLayout {
  const { layout, paper, mode, measure } = i
  const margin = marginOf(paper, i.margin), gap = gapOf(paper), title = i.title ?? 0
  const orients = i.orientation === 'portrait' ? [false] : i.orientation === 'landscape' ? [true] : [true, false]
  const plan = (wide: boolean, reserve: Reserve) => (mode === 'one' ? planOneSheet(layout, paper, { wide, reserve, margin: i.margin, title }) : planSheets(layout, i.persons, paper, i.namePt, { wide, reserve, margin: i.margin, title }))
  // How good a plan is: the chart's scale on one sheet, fewer sheets (then a larger chart) when taped.
  const score = (p: PrintPlan) => (mode === 'one' ? p.scale : -p.sheets.length + p.scale * 1e-3)
  const better = (a: number, b: number) => (mode === 'one' ? a > b * 1.03 : a > b)

  const pick = (wide: boolean, side: Side, spec = LEGEND_SIZES[i.legendSize]) => {
    const [W, H] = pageSize(paper, wide)
    const limitH = H - 2 * margin - title, limitW = W - 2 * margin
    const pack = (size: number) => i.model && packLegend(i.model, side === 'left' || side === 'right' ? { size, fit: 'height', limit: limitH, measure } : { size, fit: 'width', limit: side === 'corner' ? limitW * 0.42 : limitW, measure })
    let size = spec.ceil, laid = pack(size), p = plan(wide, NO_RESERVE), squeezed = false
    if (!laid) return null
    for (let n = 0; n < 4; n++) {
      p = plan(wide, reserveOf(side, laid, gap))
      const want = Math.max(spec.floor, Math.min(spec.ceil, p.namePt * spec.ratio))
      if (Math.abs(want - size) < 0.05) break
      size = want
      laid = pack(size)!
    }
    // Under its share of the sheet: smaller text first, down to the floor.
    while (laid.width * laid.height / (W * H) > spec.share && size > spec.floor) {
      size = Math.max(spec.floor, size - 0.25)
      laid = pack(size)!
      p = plan(wide, reserveOf(side, laid, gap))
    }
    squeezed = laid.width * laid.height / (W * H) > spec.share
    return { wide, side, laid, plan: p, size, squeezed }
  }

  const bare = orients.map((wide) => ({ wide, plan: plan(wide, NO_RESERVE) }))
  const bestBare = bare.reduce((a, b) => (better(score(b.plan), score(a.plan)) ? b : a))
  // Whether any corner is free for the smallest key (the dialog offers the corner only then).
  let cornerFree = false
  if (i.model) {
    const small = packLegend(i.model, { size: LEGEND_SIZES.small.floor, fit: 'width', limit: (bestBare.plan.widthPt - 2 * margin) * 0.42, measure })
    cornerFree = !!small && !!freeCorner({ layout, persons: i.persons, plan: bestBare.plan, w: small.width, h: small.height, obstacles: i.obstacles ?? [], gap })
  }
  const none = (): PrintLayout => ({ plan: bestBare.plan, wide: bestBare.wide, legend: null, legendBox: null, placement: 'none', share: 0, squeezed: false, cornerFree })
  if (!i.model || i.placement === 'none') return none()

  let chosen: ReturnType<typeof pick> = null
  let corner: { corner: Corner; box: PageArea } | null = null
  if (i.placement === 'corner') {
    // On the chart's own page, where it is empty: sized for the chart at full size.
    for (const { wide, plan: base } of bare) {
      const spec = LEGEND_SIZES[i.legendSize]
      const size = Math.max(spec.floor, Math.min(spec.ceil, base.namePt * spec.ratio))
      const [W] = pageSize(paper, wide)
      for (let s = size; s >= spec.floor - 0.01; s -= 0.5) {
        const laid = packLegend(i.model, { size: s, fit: 'width', limit: (W - 2 * margin) * 0.42, measure })!
        const found = freeCorner({ layout, persons: i.persons, plan: base, w: laid.width, h: laid.height, obstacles: i.obstacles ?? [], gap })
        if (found && (!chosen || better(score(base), score(chosen.plan)))) { chosen = { wide, side: 'corner', laid, plan: base, size: s, squeezed: false }; corner = found; break }
      }
    }
  }
  if (!chosen) {
    const sides = i.placement === 'auto' || i.placement === 'corner' ? SIDES : [i.placement]
    for (const wide of orients) for (const side of sides) {
      const c = pick(wide, side)
      if (c && (!chosen || better(score(c.plan), score(chosen.plan)))) chosen = c
    }
  }
  if (!chosen) return none()
  const { laid, side, wide } = chosen
  let p = chosen.plan
  const [W] = pageSize(paper, wide)
  const H = p.heightPt
  const top = margin + title, availW = W - 2 * margin, availH = H - top - margin
  let box: PageArea
  if (corner) box = corner.box
  else {
    // The key and the chart are one block: tight to each other, the block in the middle of the page, the key lined up
    // with the chart's edge. (Taped sheets keep their grid and the key's corner of the page.)
    const cw = p.scale * layout.bounds.w, ch = p.scale * layout.bounds.h
    const vertical = side === 'left' || side === 'right'
    const groupW = vertical ? laid.width + gap + cw : Math.max(cw, laid.width), groupH = vertical ? Math.max(ch, laid.height) : laid.height + gap + ch
    const gx = margin + Math.max(0, (availW - groupW) / 2), gy = top + Math.max(0, (availH - groupH) / 2)
    if (mode === 'one') {
      const chartAt = side === 'left' ? { x: gx + laid.width + gap, y: gy + (groupH - ch) / 2 } : side === 'right' ? { x: gx, y: gy + (groupH - ch) / 2 } : side === 'top' ? { x: gx + (groupW - cw) / 2, y: gy + laid.height + gap } : { x: gx + (groupW - cw) / 2, y: gy }
      p = planOneSheet(layout, paper, { wide, margin: i.margin, title, area: { ...chartAt, w: cw, h: ch } })
      box = side === 'left' ? { x: gx, y: Math.max(top, Math.min(chartAt.y, H - margin - laid.height)), w: laid.width, h: laid.height }
        : side === 'right' ? { x: gx + cw + gap, y: Math.max(top, Math.min(chartAt.y, H - margin - laid.height)), w: laid.width, h: laid.height }
        : side === 'top' ? { x: Math.max(margin, Math.min(chartAt.x, W - margin - laid.width)), y: gy, w: laid.width, h: laid.height }
        : { x: Math.max(margin, Math.min(chartAt.x, W - margin - laid.width)), y: gy + ch + gap, w: laid.width, h: laid.height }
    } else {
      box = side === 'left' ? { x: margin, y: top, w: laid.width, h: laid.height }
        : side === 'right' ? { x: W - margin - laid.width, y: top, w: laid.width, h: laid.height }
        : side === 'top' ? { x: margin, y: top, w: laid.width, h: laid.height }
        : { x: margin, y: H - margin - laid.height, w: laid.width, h: laid.height }
    }
  }
  return { plan: p, wide, legend: laid, legendBox: box, placement: side, corner: corner?.corner, share: laid.width * laid.height / (W * H), squeezed: chosen.squeezed, cornerFree }
}

/** The key's text size in a picture, in pixels: the chart's names there are 15 px. */
export const PICTURE_SIZE: Record<LegendSize, number> = { small: 12, medium: 13.5, large: 15 }
/** The space between the key and the chart in a picture. */
export const PICTURE_GAP = 24

export interface PicturePlan {
  /** The picture's content (inside its margins, under its header), at scale 1. */
  width: number
  height: number
  /** Where the chart's bounds start in it. */
  chartAt: { x: number; y: number }
  legend: LaidOutLegend | null
  legendBox: PageArea | null
  placement: Side | 'none'
}

/** A picture of the chart has no page: it is as large as the chart and the key together, the key beside, above or over it. */
export function planPicture(i: { layout: Layout; persons: Map<string, Person>; model: LegendModel | null; placement: Placement; legendSize: LegendSize; measure: Measure; obstacles?: readonly Box[] }): PicturePlan {
  const { w: bw, h: bh } = i.layout.bounds
  const cw0 = Math.max(bw, 420), slack = (cw0 - bw) / 2
  const size = PICTURE_SIZE[i.legendSize]
  const bare: PicturePlan = { width: cw0, height: bh, chartAt: { x: slack, y: 0 }, legend: null, legendBox: null, placement: 'none' }
  if (!i.model || i.placement === 'none') return bare
  const automatic = i.placement === 'auto' || i.placement === 'corner'
  // Keep a horizontal family broad and put its key underneath; give a tall family its width back by using the right side.
  const side: Side = automatic ? (bw >= bh ? 'bottom' : 'right') : i.placement as Side
  if (i.placement === 'corner') {
    const laid = packLegend(i.model, { size, fit: 'width', limit: cw0 * 0.42, measure: i.measure })
    if (laid) {
      const sheet = { x0: i.layout.bounds.x - slack, y0: i.layout.bounds.y, x1: i.layout.bounds.x + bw + slack, y1: i.layout.bounds.y + bh, row: 0, col: 0 }
      const area = { x: 0, y: 0, w: cw0, h: bh }
      const found = freeCorner({ layout: i.layout, persons: i.persons, plan: { widthPt: cw0, heightPt: bh, scale: 1, namePt: 15, sheets: [sheet], cutsCard: false, marginPt: 0, area }, w: laid.width, h: laid.height, obstacles: i.obstacles ?? [], gap: 8 })
      if (found) return { ...bare, legend: laid, legendBox: found.box, placement: 'corner' }
    }
  }
  const vertical = side === 'left' || side === 'right'
  const laid = packLegend(i.model, vertical ? { size, fit: 'height', limit: Math.max(bh, 380), measure: i.measure } : { size, fit: 'width', limit: cw0, measure: i.measure })
  if (!laid) return bare
  if (vertical) {
    const ch = Math.max(bh, laid.height), cw = cw0 + laid.width + PICTURE_GAP
    const chartX = side === 'left' ? laid.width + PICTURE_GAP + slack : slack
    return { width: cw, height: ch, chartAt: { x: chartX, y: (ch - bh) / 2 }, legend: laid, legendBox: { x: side === 'left' ? 0 : cw0 + PICTURE_GAP, y: (ch - laid.height) / 2, w: laid.width, h: laid.height }, placement: side }
  }
  const cw = Math.max(cw0, laid.width), ch = bh + laid.height + PICTURE_GAP
  const chartY = side === 'top' ? laid.height + PICTURE_GAP : 0
  return { width: cw, height: ch, chartAt: { x: (cw - bw) / 2, y: chartY }, legend: laid, legendBox: { x: (cw - laid.width) / 2, y: side === 'top' ? 0 : bh + PICTURE_GAP, w: laid.width, h: laid.height }, placement: side }
}

/** Height kept at the top of the page for the title block, on the same steps as the margins. */
/** How much the title block's text is scaled on a paper: 1 on A4. */
export const titleScale = (paper: PaperLike) => spacing(paper) / (2 * 72 / 25.4)
export const titleHeight = (paper: PaperLike) => { const f = titleScale(paper); return f * (TITLE_PT * 1.25 + META_PT * 1.4) + gapOf(paper) }
/** The title block's text sizes in points on A4 (scaled with the paper's spacing). */
export const TITLE_PT = 14, META_PT = 8
