// How the chart's lines are drawn, apart from where they go. The layout gives each line as a route: the points where it
// starts, turns and ends, all joined by horizontal and vertical runs. Here a route becomes an SVG path in one of three
// styles, and every size of a line (its width, a couple's dot, the gap of a double marriage line, a corner's radius)
// is worked out from one line width, so the chart stays tidy at any thickness. The screen, printing, the picture and
// the SVG file all draw the paths made here, so they look the same.

import type { AvatarStyle } from '../chart-avatar'
import type { SheetStyle } from '../chart-sheet'

export interface YearAxis {
  rowYears?: { x: number; y: number; top: number; bottom: number; text: string }[]
}

export type Pt = [number, number]
/** square: right angles with sharp corners; rounded: right angles with round corners; smooth: S-curves, no corners. */
export type LineKind = 'square' | 'rounded' | 'smooth'

/** What the person can choose about the chart's lines. Every field is optional where it is taken in. */
export interface ChartStyle {
  lines: LineKind
  /** Width of a parent–child line on screen, in CSS px at zoom 1. */
  lineWidth: number
  /** A couple's dot, as a multiple of the line width (its radius). */
  dot: number
  /** A marriage as one thicker line, or as two thin lines with a gap the width of a line. */
  marriage: 'single' | 'double'
  /** How round a corner is, as a multiple of the radius that suits the line's width. */
  round?: number
  /** Off: the rows keep their first places and a line may step aside on its way (lib/graph/align.ts is skipped). */
  straight?: boolean
  // What the archive chose for the rest of the chart (lib/chart-look.ts). Absent: the app's own look.
  colors?: LineColors
  avatar?: AvatarStyle
  /** The portrait of someone without a photo (lib/avatar.ts, faceAvatar). */
  faces?: FaceKind
  sheet?: SheetStyle
}
export type FaceKind = 'drawn' | 'silhouette' | 'initials'
/** Colours of the lines of kinship and of marriage, on the screen and on white paper; the couples' dots (null: the app's ink). */
export interface LineColors { line: string; union: string; onPaper: string; unionOnPaper: string; dot: string | null }

/** How the app looked before lines could be chosen: rounded corners, 1.5 px lines, a 5 px dot, one marriage line. */
export const DEFAULT_CHART_STYLE: ChartStyle = { lines: 'rounded', lineWidth: 1.5, dot: 10 / 3, marriage: 'single' }
/** Narrower than this vanishes on paper; wider swamps the captions. */
const MIN_WIDTH = 0.5, MAX_WIDTH = 6

/** Every size the drawing needs, from the line width; screen px at zoom 1. Printing scales them by its own factor. */
export interface ResolvedChartStyle extends ChartStyle {
  /** lineWidth / 1.5: how much thicker than the default everything is. */
  k: number
  /** Stroke of a marriage line: 5/3 of a line when single; a line when double. */
  unionWidth: number
  /** A double marriage line is two lines this far from its middle (a gap of one line width between them). */
  doubleOffset: number
  /** Radius of a couple's dot, and the paper-coloured ring around it. */
  dotR: number
  dotRing: number
  /** The paper-coloured band under a family's lines (four line widths), so a crossing reads as one line over another. */
  halo: number
  /** Radius of a rounded corner; a smooth line's turns that are not steps get three times this. */
  corner: number
  /** The slashes across an ended marriage: their stroke and their size, as a multiple of the default. */
  endMarkWidth: number
  endMarkScale: number
}

/** The style with every size worked out. Missing or out-of-range fields fall back to the default. */
export function resolveChartStyle(style: Partial<ChartStyle> = {}): ResolvedChartStyle {
  const lines: LineKind = style.lines === 'square' || style.lines === 'smooth' || style.lines === 'rounded' ? style.lines : DEFAULT_CHART_STYLE.lines
  const w = Number.isFinite(style.lineWidth) ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, style.lineWidth!)) : DEFAULT_CHART_STYLE.lineWidth
  const marriage = style.marriage === 'double' ? 'double' : 'single'
  const k = w / DEFAULT_CHART_STYLE.lineWidth
  const unionWidth = marriage === 'double' ? w : (w * 5) / 3
  const doubleOffset = marriage === 'double' ? 2.5 * w : 0
  // The dot is always wider than the band of the marriage line it sits on, so it never looks like a hole in it.
  const band = marriage === 'double' ? 2 * doubleOffset + w : unionWidth
  const dot = Number.isFinite(style.dot) && style.dot! >= 0 ? style.dot! : DEFAULT_CHART_STYLE.dot
  // None at all is a choice too.
  const dotR = dot ? Math.max(dot * w, band / 2 + w) : 0
  const round = Number.isFinite(style.round) ? Math.min(4, Math.max(0.25, style.round!)) : 1
  return {
    ...style, round, lines, lineWidth: w, dot, marriage, k, unionWidth, doubleOffset, dotR,
    dotRing: (w * 4) / 3,
    halo: 4 * w,
    corner: Math.max(3, (w * 16) / 3) * round,
    endMarkWidth: doubleOffset ? 1.5 * w : (w * 7) / 6,
    endMarkScale: Math.max(1, k) * (doubleOffset ? 1.35 : 1),
  }
}

/** A dash pattern of the default style, stretched to the line width so dashes do not turn into dots on thick lines. */
export const scaleDash = (dash: readonly number[] | undefined, s: ResolvedChartStyle) => dash?.map((n) => +(n * s.k).toFixed(2))

/** Hundredths of a pixel. */
const n = (v: number) => +v.toFixed(2)

/**
 * A line's way across the chart. `bands`, by index of the run that starts at that point, give the height a smooth line
 * may use around a horizontal run: the gap between two rows, so its curve never passes over a name or a date.
 */
export interface Route { points: Pt[]; bands?: (readonly [number, number] | undefined)[] }

/** Without repeated points and without points in the middle of a straight run; each band moved to the run that holds its point. */
function simplify(route: Route) {
  const pts: Pt[] = []
  // Hundredths of a pixel: a difference of rounding is not a step.
  for (const [x, y] of route.points) {
    const p: Pt = [n(x), n(y)]
    if (pts.length && pts.at(-1)![0] === p[0] && pts.at(-1)![1] === p[1]) continue
    if (pts.length >= 2) {
      const a = pts.at(-2)!, b = pts.at(-1)!
      if ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1])) pts.pop()
    }
    pts.push(p)
  }
  const bands: (readonly [number, number] | undefined)[] = pts.map(() => undefined)
  route.points.forEach(([x, y], i) => {
    const band = route.bands?.[i]
    if (!band) return
    const p: Pt = [n(x), n(y)]
    const j = pts.findIndex((q, k) => k + 1 < pts.length && q[1] === p[1] && pts[k + 1][1] === p[1] && Math.min(q[0], pts[k + 1][0]) <= p[0] && Math.max(q[0], pts[k + 1][0]) >= p[0])
    if (j >= 0) bands[j] = band
  })
  return { pts, bands }
}

/** How tall the S-curve over a horizontal run at y may be on each side, within its band. */
export const sSpan = (y: number, band: readonly [number, number] | undefined) => (band ? Math.max(0, Math.min(y - band[0], band[1] - y)) : Infinity)

/** The path of a route in a style. */
export function routePath(route: Route, style: Pick<ResolvedChartStyle, 'lines' | 'corner'>): string {
  const { pts, bands } = simplify(route)
  if (!pts.length) return ''
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`
  if (pts.length === 1) return d
  if (style.lines === 'square') {
    for (const p of pts.slice(1)) d += `L${n(p[0])} ${n(p[1])}`
    return d
  }
  // Each point i (not the ends) is a corner; in a smooth line a vertical-horizontal-vertical step going one way
  // becomes one S-curve, its two corners replaced by a curve that leaves and arrives vertically.
  const vertical = (i: number) => pts[i][0] === pts[i + 1][0]
  const len = (i: number) => Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1])
  const isStep = (i: number) =>
    style.lines === 'smooth' && i >= 1 && i + 2 < pts.length && !vertical(i) && vertical(i - 1) && vertical(i + 1) &&
    Math.sign(pts[i][1] - pts[i - 1][1]) === Math.sign(pts[i + 2][1] - pts[i + 1][1])
  const steps = new Set<number>()
  for (let i = 1; i + 2 < pts.length; i++) if (isStep(i)) steps.add(i)
  /** How much of vertical run i a curve at one of its ends may use: all of it at an end of the line, else half. */
  const share = (i: number) => (i === 0 || i === pts.length - 2 ? len(i) : len(i) / 2)
  let at: Pt = pts[0]
  const lineTo = (p: Pt) => { if (p[0] !== at[0] || p[1] !== at[1]) d += `L${n(p[0])} ${n(p[1])}`; at = p }
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]
    if (steps.has(i)) {
      const q = pts[i + 1], dir = Math.sign(p[1] - pts[i - 1][1])
      const h = Math.min(share(i - 1), share(i + 1), sSpan(p[1], bands[i]))
      const y0 = p[1] - dir * h, y1 = p[1] + dir * h
      lineTo([p[0], y0])
      // Vertical tangents at both ends; the middle of the curve is the middle of the run.
      d += `C${n(p[0])} ${n(p[1])} ${n(q[0])} ${n(p[1])} ${n(q[0])} ${n(y1)}`
      at = [q[0], y1]
      i++
      continue
    }
    const next = pts[i + 1]
    if (!next) { lineTo(p); continue }
    const want = style.lines === 'smooth' ? 3 * style.corner : style.corner
    const prev = pts[i - 1]
    const r = Math.min(want, Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 2, Math.hypot(next[0] - p[0], next[1] - p[1]) / 2)
    const inX = Math.sign(p[0] - prev[0]), inY = Math.sign(p[1] - prev[1]), outX = Math.sign(next[0] - p[0]), outY = Math.sign(next[1] - p[1])
    lineTo([p[0] - inX * r, p[1] - inY * r])
    d += `Q${n(p[0])} ${n(p[1])} ${n(p[0] + outX * r)} ${n(p[1] + outY * r)}`
    at = [p[0] + outX * r, p[1] + outY * r]
  }
  return d
}

/** A route moved sideways by `by` (to the left of its direction of travel), corners kept square: one line of a double line. */
export function offsetRoute(points: Pt[], by: number): Pt[] {
  const pts = simplify({ points }).pts
  if (pts.length < 2 || !by) return pts
  // Each run's normal, pointing left of travel; a corner moves along both of its runs' normals.
  const normal = (a: Pt, b: Pt): Pt => { const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]); return [dy * by, -dx * by] }
  return pts.map((p, i) => {
    const a = normal(pts[Math.max(0, i - 1)], pts[Math.max(1, i)])
    const b = normal(pts[Math.min(i, pts.length - 2)], pts[Math.min(i + 1, pts.length - 1)])
    // Perpendicular runs: the offsets add; the ends and straight joins use their one normal.
    return [p[0] + (a[0] || b[0]), p[1] + (a[1] || b[1])]
  })
}

/**
 * The sizes printing, the picture and the SVG file draw with, in chart units. Paper had thinner lines than the screen
 * from the start (1.3 and 1.8 against 1.5 and 2.5, a dot of 4 against 5); they keep those proportions at every width.
 */
export function paperStrokes(s: ResolvedChartStyle) {
  return {
    /** The archive's own colours, when it chose any. */
    lineColor: s.colors?.onPaper, unionColor: s.colors?.unionOnPaper, dotColor: s.colors?.dot ?? undefined,
    line: 1.3 * s.k,
    union: s.marriage === 'double' ? 1.3 * s.k : 1.8 * s.k,
    dotR: (s.dotR * 4) / 5,
    dotRing: 1.3 * s.k,
    endWidth: s.endMarkWidth,
    endScale: s.endMarkScale,
  }
}

export const chartColorVars = (c: LineColors): Record<string, string> => ({ '--line-c': c.line, '--union-c': c.union, ...(c.dot && { '--dot-c': c.dot }) })

/** The CSS variables the screen's lines read (app/globals.css: .line, .union, .line-halo, .dot, .union-end). */
export function chartCssVars(s: ResolvedChartStyle): Record<string, string> {
  const px = (v: number) => `${+v.toFixed(3)}px`
  return {
    '--line-w': px(s.lineWidth), '--union-w': px(s.unionWidth), '--halo-w': px(s.halo), '--dot-r': px(s.dotR), '--dot-ring': px(s.dotRing), '--end-w': px(s.endMarkWidth),
    ...(s.colors && chartColorVars(s.colors)),
  }
}

/** The year axis: the size of its dates (the screen's own), the dash of its line, the dot between two dates, the clearance around each. */
export const YEAR_PX = 12, YEAR_DASH = [2, 3], YEAR_DOT = 2, YEAR_CLEAR = 2
/** Each row's colour, in turn: the axis shows which dates belong to which row. */
export const YEAR_COLORS = ['#8f3744', '#854e12', '#74365c', '#973c24'] as const

/** One mark of the year axis, in chart units: a vertical dashed line, a date centred on x at its baseline y, or a dot. */
export type YearMark =
  | { k: 'line'; x: number; y1: number; y2: number; dash: readonly number[]; color: string }
  | { k: 'text'; x: number; y: number; px: number; text: string; color: string }
  | { k: 'dot'; x: number; y: number; r: number; color: string }

/**
 * The year axis of the printed charts, the same on paper, in the picture and in the SVG file (the screen draws its own in
 * components/chart-views/row-years.tsx). A row with two years has the first above its centre (y) and the last below it, with
 * a dot on the centre; a row with one year has that date on the centre alone. One dashed line runs down the rows, cut where
 * the dates and the dots are, so it shows between the rows. Dates and dots take their row's colour in turn.
 */
export function* yearAxis(layout: YearAxis, lineColor: string): Generator<YearMark> {
  const rows = layout.rowYears ?? []
  if (!rows.length) return
  const marks: YearMark[] = [], cuts: [number, number][] = []
  let top = Infinity, bottom = -Infinity
  rows.forEach((row, i) => {
    const color = YEAR_COLORS[i % YEAR_COLORS.length]
    top = Math.min(top, row.top)
    bottom = Math.max(bottom, row.bottom)
    const years = row.text.split('–')
    const dates: [string, number][] = years.length > 1 ? [[years[0], row.y - 5], [years[1], row.y + 14]] : [[row.text, row.y + 4]]
    for (const [text, y] of dates) {
      marks.push({ k: 'text', x: row.x, y, px: YEAR_PX, text, color })
      cuts.push([y - 0.75 * YEAR_PX - YEAR_CLEAR, y + YEAR_CLEAR])
    }
    if (years.length > 1) {
      marks.push({ k: 'dot', x: row.x, y: row.y, r: YEAR_DOT, color })
      cuts.push([row.y - YEAR_DOT - YEAR_CLEAR, row.y + YEAR_DOT + YEAR_CLEAR])
    }
  })
  // The line runs from the top row to the bottom one, down the first row's x, skipping every cut.
  const x = rows[0].x
  const run = (y1: number, y2: number): YearMark => ({ k: 'line', x, y1, y2, dash: YEAR_DASH, color: lineColor })
  let at = top
  for (const [a, b] of cuts.sort((p, q) => p[0] - q[0])) {
    if (at >= bottom) break
    if (a > at) yield run(at, Math.min(a, bottom))
    at = Math.max(at, b)
  }
  if (at < bottom) yield run(at, bottom)
  yield* marks
}

/** The box a year mark covers, to skip the marks that are off the sheet being drawn. */
export function yearMarkBox(m: YearMark): [number, number, number, number] {
  if (m.k === 'line') return [m.x - 1, m.y1, m.x + 1, m.y2]
  if (m.k === 'dot') return [m.x - m.r, m.y - m.r, m.x + m.r, m.y + m.r]
  return [m.x - 1.5 * m.px, m.y - m.px, m.x + 1.5 * m.px, m.y + m.px / 2]
}
