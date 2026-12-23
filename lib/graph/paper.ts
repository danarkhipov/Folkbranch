// The pattern of the chart's paper, dots or squares, as a few still sheets moved by the compositor: which of them are seen at a zoom, how strongly, and where they lie.

import { DOT_R, GRID_W, SHEET_STEP } from '../chart-sheet'

/** Between two dots, in the chart's px; the first dot stands half a step from the chart's origin. Squares lie the same way. */
export const DOT_STEP = SHEET_STEP.dots

/** One sheet of dots: `scale` of its drawing on the chart, and the step and width of a dot (or a line) it is drawn with. */
export interface PaperSheet { scale: number; step: number; dot: number; opacity: (k: number) => number }

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x) }
/** The dots twice as far apart come in, and the finer ones go, between 0.78 and 0.55 of the zoom the finer ones are drawn for. */
const handover = (halvings: number) => smooth((halvings - 0.35) / 0.5)

/** From this zoom on the double-size drawing is seen alone. */
const CLOSE = 1.3

/**
 * Each level has its dots twice as far apart and twice as large as the one before, every one of them on a dot of that one: zooming
 * out, every other dot fades while the rest grow into the next level, so the paper never turns into a dense screen. Eight
 * halvings reach the smallest zoom (MIN_ZOOM). The last sheet is the first level drawn at double size, and takes its place in a close view, which so stays sharp.
 */
const sheets = (apart: number, width: number): PaperSheet[] => [
  ...Array.from({ length: 9 }, (_, n): PaperSheet => ({
    scale: 2 ** n, step: apart, dot: width,
    opacity: (k) => { const out = -Math.log2(k) - n; return (n ? handover(out + 1) : k < CLOSE ? 1 : 0) * (1 - handover(out)) },
  })),
  { scale: 0.5, step: apart * 2, dot: width * 2, opacity: (k) => smooth((k - 1.05) / (CLOSE - 1.05)) },
]
export const PAPER_SHEETS = sheets(DOT_STEP, 2 * DOT_R)
export const GRID_SHEETS = sheets(SHEET_STEP.grid, GRID_W)

/** The smallest a sheet's own px ever get on the screen while it is seen: the canvas is covered by a sheet this much larger. */
const SMALLEST = 0.525
/** Dots past the edge on every side: room for an animated move between two of its moments. */
const SPARE = 8
/** The size of a sheet for a canvas this wide (or tall), in the sheet's px; in coarse steps, so that resizing a window seldom redraws it. */
export const sheetSize = (canvas: number, apart = DOT_STEP) => Math.ceil((Math.ceil(canvas / 256) * 256 / SMALLEST + 2 * SPARE * apart) / (2 * apart)) * 2 * apart

/**
 * Where a sheet's corner lies on the chart so that its middle is by `centre` (one axis, the chart's px). It only ever moves by whole
 * steps of its dots, which cannot be seen: the paper looks endless, and no dot leaves its place on the chart.
 */
export function sheetAt({ scale, step }: PaperSheet, centre: number, size: number, first0 = DOT_STEP) {
  const apart = step * scale, first = (first0 - apart) / 2
  return first + Math.round((centre - size * scale / 2 - first) / apart) * apart
}
