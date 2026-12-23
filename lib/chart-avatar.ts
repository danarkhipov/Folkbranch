// The frame of a portrait on the chart when the archive chose its own (lib/chart-look.ts): the shape, the ring, the mat
// around it and the pattern at its edge, as plain paths around 0, 0 in chart units (y down). The screen, the PDF, the
// picture and the SVG file all draw these, so a portrait has one look everywhere. Pure: no React, no canvas.

export type AvatarShape = 'circle' | 'rounded' | 'square'
export type AvatarEdge = 'none' | 'dashed' | 'double' | 'stamp'

export interface AvatarStyle {
  shape: AvatarShape
  /** Width of the ring at the portrait's edge; 0 for none. */
  ring: number
  /** The light mat that lifts the portrait off the lines behind it. */
  mat: boolean
  edge: AvatarEdge
  /** The ring's colour; null: by sex. */
  color: string | null
}

export const MAT = '#fffdf8'
const STAMP_LINE = '#b9a98a'

/** Half the height of a portrait: a pattern at the edge takes its room from the portrait, so the lines and names stay where they are. */
export const avatarHalf = (a: AvatarStyle) => (a.edge === 'none' ? 30 : 27)

/** The portrait's own window: half its width, half its height, the radius of its corners. */
export function avatarBox(a: AvatarStyle) {
  const hh = avatarHalf(a)
  if (a.shape === 'circle') return { hw: hh, hh, r: Infinity }
  return { hw: hh, hh, r: a.shape === 'rounded' ? hh * 0.4 : 3 }
}

const f = (v: number) => +v.toFixed(2)

/** The outline of the window grown by `o`, scaled by `k` around cx, cy. */
export function avatarOutline(a: AvatarStyle, o = 0, { k = 1, cx = 0, cy = 0 } = {}) {
  const b = avatarBox(a)
  const w = (b.hw + o) * k, h = (b.hh + o) * k
  if (b.r === Infinity) return `M${f(cx - w)} ${f(cy)}A${f(w)} ${f(h)} 0 1 1 ${f(cx + w)} ${f(cy)}A${f(w)} ${f(h)} 0 1 1 ${f(cx - w)} ${f(cy)}Z`
  const r = (b.r + o) * k
  return `M${f(cx - w + r)} ${f(cy - h)}H${f(cx + w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(cx + w)} ${f(cy - h + r)}V${f(cy + h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(cx + w - r)} ${f(cy + h)}H${f(cx - w + r)}A${f(r)} ${f(r)} 0 0 1 ${f(cx - w)} ${f(cy + h - r)}V${f(cy - h + r)}A${f(r)} ${f(r)} 0 0 1 ${f(cx - w + r)} ${f(cy - h)}Z`
}

interface Along { x: number; y: number; nx: number; ny: number }
/** `n` points evenly along the outline, clockwise, each with the direction out of it; and the outline's length. */
export function alongOutline(a: AvatarStyle, o: number, n: number): { points: Along[]; length: number } {
  const b = avatarBox(a), w = b.hw + o, h = b.hh + o
  const raw: Along[] = []
  const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps: number) => {
    for (let i = 0; i < steps; i++) {
      const t = from + ((to - from) * i) / steps, c = Math.cos(t), s = Math.sin(t)
      const len = Math.hypot(c / rx, s / ry)
      raw.push({ x: cx + rx * c, y: cy + ry * s, nx: c / rx / len, ny: s / ry / len })
    }
  }
  if (b.r === Infinity) arc(0, 0, w, h, -Math.PI / 2, 1.5 * Math.PI, 360)
  else {
    const r = b.r + o, q = Math.PI / 2
    const side = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => { for (let i = 0; i < 30; i++) raw.push({ x: x0 + ((x1 - x0) * i) / 30, y: y0 + ((y1 - y0) * i) / 30, nx, ny }) }
    side(0, -h, w - r, -h, 0, -1); arc(w - r, -h + r, r, r, -q, 0, 16)
    side(w, -h + r, w, h - r, 1, 0); arc(w - r, h - r, r, r, 0, q, 16)
    side(w - r, h, -w + r, h, 0, 1); arc(-w + r, h - r, r, r, q, 2 * q, 16)
    side(-w, h - r, -w, -h + r, -1, 0); arc(-w + r, -h + r, r, r, 2 * q, 3 * q, 16)
    side(-w + r, -h, 0, -h, 0, -1)
  }
  const at = [0]
  for (let i = 1; i <= raw.length; i++) at.push(at[i - 1] + Math.hypot(raw[i % raw.length].x - raw[i - 1].x, raw[i % raw.length].y - raw[i - 1].y))
  const length = at[raw.length]
  const points: Along[] = []
  for (let k = 0, j = 0; k < n; k++) {
    const want = (k / n) * length
    while (at[j + 1] < want) j++
    const p = raw[j], q = raw[(j + 1) % raw.length], t = (want - at[j]) / (at[j + 1] - at[j] || 1)
    points.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, nx: p.nx, ny: p.ny })
  }
  return { points, length }
}

export interface AvatarInk { d: string; fill?: string; stroke?: string; width?: number; dash?: number[] }

/** How far the mat reaches past the portrait; 0 without one. */
export const matWidth = (a: AvatarStyle) => (!a.mat ? 0 : Math.max(5, a.ring + 2.5))

/** A stamp's paper: its edge is bitten by small half-circles. */
function stampPath(a: AvatarStyle, o: number) {
  const n = 2 * Math.round(alongOutline(a, o, 1).length / 9.2)
  const pts = alongOutline(a, o, n).points
  return pts.map((p, i) => {
    const q = pts[(i + 1) % n], r = Math.hypot(q.x - p.x, q.y - p.y) / 2
    return `${i ? '' : `M${f(p.x)} ${f(p.y)}`}${i % 2 ? `A${f(r)} ${f(r)} 0 0 0 ${f(q.x)} ${f(q.y)}` : `L${f(q.x)} ${f(q.y)}`}`
  }).join('') + 'Z'
}

/**
 * What lies under the portrait and what goes over its edge, for a ring of this colour. `under` holds the mat and the
 * pattern; `over` the ring, just outside the portrait's window.
 */
export function avatarInk(a: AvatarStyle, color: string): { under: AvatarInk[]; over: AvatarInk[] } {
  const under: AvatarInk[] = [], over: AvatarInk[] = []
  const g = a.ring
  if (a.edge === 'stamp') under.push({ d: stampPath(a, g + 5), fill: MAT, stroke: STAMP_LINE, width: 0.8 })
  else if (a.mat) under.push({ d: avatarOutline(a, a.edge === 'none' ? matWidth(a) : g + 4.8), fill: MAT })
  if (a.edge === 'double') under.push({ d: avatarOutline(a, g + 2.2), stroke: color, width: 1.2 })
  if (a.edge === 'dashed') {
    const o = g + 2.3, { length } = alongOutline(a, o, 1), step = length / Math.round(length / 6)
    under.push({ d: avatarOutline(a, o), stroke: color, width: 1.5, dash: [f(step * 0.58), f(step * 0.42)] })
  }
  if (g) over.push({ d: avatarOutline(a, g / 2), stroke: color, width: g })
  return { under, over }
}

const svgInk = (ink: AvatarInk) => `<path d="${ink.d}" fill="${ink.fill ?? 'none'}"${ink.stroke ? ` stroke="${ink.stroke}" stroke-width="${ink.width}"` : ''}${ink.dash ? ` stroke-dasharray="${ink.dash.join(' ')}"` : ''}/>`
/** The same as SVG markup. */
export const avatarSvg = (inks: AvatarInk[]) => inks.map(svgInk).join('')

/** The pattern behind a card's portrait on the screen, as a picture 80 units a side with the portrait in its middle. */
export const avatarEdgeUrl = (a: AvatarStyle, color: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="-40 -40 80 80">${avatarSvg(avatarInk(a, color).under)}</svg>`)}")`
