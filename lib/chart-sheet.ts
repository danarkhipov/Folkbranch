// What the chart lies on: the tone of the paper and a quiet pattern of dots or squares over it. Pure: the screen takes it
// as CSS variables (app/globals.css), the exports draw the same pattern with their own pen.

export type SheetPattern = 'none' | 'dots' | 'grid'
export interface SheetStyle {
  paper: string
  pattern: SheetPattern
  /** The colour of the dots or squares. */
  ink: string
  /** The grain of the paper: a picture that repeats without a seam, its mean colour the paper's, `side` units square. */
  tile?: { url: string; side: number }
}

/** The tile's bytes; null when it does not come: the paper is then its plain tone. */
export async function tileBlob(sheet: SheetStyle): Promise<Blob | null> {
  const tile = ['/textures/landing.webp', '/textures/white.webp', '/textures/watercolor.webp', '/textures/linen.webp',
    '/textures/kraft.webp', '/textures/parchment.webp', '/textures/cardboard.webp'].find(path => path === sheet.tile?.url)
  if (!tile) return null
  try { const r = await fetch(tile); return r.ok ? await r.blob() : null } catch { return null }
}

/** Between two dots or two lines, in chart units; a dot's radius and a line's width. */
export const SHEET_STEP: Record<SheetPattern, number> = { none: 0, dots: 22, grid: 24 }
export const DOT_R = 0.9, GRID_W = 1
/** No more marks than this on one drawing: past it they are closer than the eye can tell. */
const MOST = 60_000

/** The pattern over a box, as one path: dots to be filled, or lines to be stroked `GRID_W` wide. Empty when there is none. */
export function sheetMarks(sheet: SheetStyle, x: number, y: number, w: number, h: number): string {
  if (sheet.pattern === 'none') return ''
  const dots = sheet.pattern === 'dots'
  let step = SHEET_STEP[sheet.pattern]
  while ((w / step) * (dots ? h / step : 1) > MOST) step *= 2
  const n = (v: number) => +v.toFixed(2)
  let d = ''
  const x0 = Math.ceil(x / step) * step, y0 = Math.ceil(y / step) * step
  if (dots) {
    for (let cy = y0; cy <= y + h; cy += step) for (let cx = x0; cx <= x + w; cx += step) d += `M${n(cx - DOT_R)} ${n(cy)}a${DOT_R} ${DOT_R} 0 1 0 ${2 * DOT_R} 0a${DOT_R} ${DOT_R} 0 1 0 ${-2 * DOT_R} 0Z`
  } else {
    for (let cy = y0; cy <= y + h; cy += step) d += `M${n(x)} ${n(cy)}H${n(x + w)}`
    for (let cx = x0; cx <= x + w; cx += step) d += `M${n(cx)} ${n(y)}V${n(y + h)}`
  }
  return d
}
