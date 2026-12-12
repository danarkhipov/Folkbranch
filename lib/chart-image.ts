// The chart as one picture, made in the browser: a relative can open it on a phone or print it without the app.
// Drawn from the same layout as the PDF, at a scale where the smallest text, the years, is still crisp when zoomed.
import { AVATAR_CY, type Layout } from './graph/layout'
import { lifeYears, personName, unionEnd, type Person } from './types'
import { FIRST, SECOND } from './brand'
import { AVATAR, COLORS, MARK_ICON, MARK_R, markPill, NAME_PX, PILL, pillOf, RINGS, squarePortrait, TEXT_MAX, TIE_STUB_TEXT, wrapText, YEARS_PX, type PrintMark, type PrintMarks, type PrintTie } from './chart-style'
import { CIVIL_DASH, endMarks, LINE_DASH } from './legend-symbols'
import { boxPath, KEY_BOX, type LaidOutLegend, type LegendOp } from './legend-layout'
import type { PicturePlan } from './print-legend'
import { loadPrintFonts } from './print-fonts'

const { ink: INK, soft: SOFT, line: LINE, paper: PAPER, accent: ACCENT } = COLORS
const MARGIN = 40, HEADER = 72, FOOTER = 28

// Browsers refuse canvases past these: Chrome near 268 Mpx, Safari on phones near 16.7 Mpx, every one past 16 384 px a side.
const MAX_SIDE = 16_384
const MAX_AREA = 16_000_000

/** How much the layout is enlarged: 3× (300 dpi) when it fits, less for a very large family, never under 1×. */
export function imageScale(width: number, height: number, wanted = 3) {
  const { w, h } = imageBox(width, height)
  return Math.max(1, Math.min(wanted, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h))))
}

/** The picture before scaling: the chart and its key (`width` × `height`, as lib/print-legend.ts planPicture made them), a header with the family's name, a footer and margins. */
export const imageBox = (width: number, height: number) => ({ w: width + 2 * MARGIN, h: height + 2 * MARGIN + HEADER + FOOTER })

/** The picture's size in pixels, as the browser will make it; `wanted` is dpi / 100. */
export const imagePixels = (width: number, height: number, wanted = 3) => {
  const { w, h } = imageBox(width, height), s = imageScale(width, height, wanted)
  return { w: Math.round(w * s), h: Math.round(h * s), scale: s, lowered: s < wanted - 0.001 }
}

export interface ImageInput {
  layout: Layout; persons: Person[]; title: string; subtitle: string; hiddenLabel: string; madeWith: string; onProgress?: (done: number, total: number) => void
  /** Genogram markers and their legend, as the chart's layers chose them. */
  marks?: PrintMarks
  ties?: PrintTie[]
  /** The key and where it and the chart stand (lib/print-legend.ts planPicture), in this picture's own units. */
  plan?: PicturePlan
  /** Pixels a chart unit is drawn in: dpi / 100. */
  wanted?: number
  /** White, the tone of old paper, or none at all. */
  background?: 'white' | 'paper' | 'none'
  /** The chart's layers: photos or drawn portraits, and years under the name. */
  photos?: boolean
  dates?: boolean
}

/** One marker's disc with its icon, centred at x, y. */
function drawMark(x: CanvasRenderingContext2D, m: PrintMark, cx: number, cy: number, r = MARK_R) {
  x.fillStyle = m.bg; x.strokeStyle = PAPER; x.lineWidth = 3
  x.beginPath(); x.arc(cx, cy, r, 0, 2 * Math.PI); x.stroke(); x.fill()
  x.strokeStyle = m.border; x.lineWidth = 1
  x.stroke()
  const size = (MARK_ICON * r) / MARK_R
  if (m.picture) {
    // An uploaded icon, made square by lib/print-marks.ts, in the box a line icon has, as on the screen.
    x.drawImage(m.picture, cx - size / 2, cy - size / 2, size, size)
    return
  }
  x.save()
  x.translate(cx - size / 2, cy - size / 2)
  x.scale(size / 24, size / 24)
  x.strokeStyle = m.fg; x.lineWidth = 2.25; x.lineCap = 'round'; x.lineJoin = 'round'
  for (const d of m.paths) x.stroke(new Path2D(d))
  x.restore()
}

/** A card's markers as the one pill at the portrait's right shoulder, as on the screen; the portrait's centre at cx, cy. */
function drawPill(x: CanvasRenderingContext2D, around: { shown: PrintMark[]; more: number }, cx: number, cy: number) {
  const { shown, count } = pillOf(around)
  x.font = `700 ${PILL.countPx}px "FB Sans"`
  const pill = markPill(shown.length, count ? x.measureText(count).width : null)
  // Half a pixel in, so the border's line stays inside the pill's size.
  const left = cx + pill.x + 0.5, top = cy + pill.y + 0.5, w = pill.w - 1, r = pill.r - 0.5
  x.fillStyle = PILL.paper; x.strokeStyle = PILL.border; x.lineWidth = 1
  x.beginPath()
  x.moveTo(left + r, top); x.lineTo(left + w - r, top)
  x.arc(left + w - r, top + r, r, -Math.PI / 2, Math.PI / 2)
  x.lineTo(left + r, top + 2 * r)
  x.arc(left + r, top + r, r, Math.PI / 2, (3 * Math.PI) / 2)
  x.closePath(); x.fill(); x.stroke()
  shown.forEach((m, i) => drawMark(x, m, cx + pill.discs[i].cx, cy + pill.discs[i].cy, PILL.dot))
  if (count && pill.count) {
    x.fillStyle = SOFT; x.font = `700 ${PILL.countPx}px "FB Sans"`
    x.fillText(count, cx + pill.count.x, cy + pill.count.cy + PILL.countPx * 0.36)
  }
}

const CANVAS_FONT = { serif: '600 {px}px "FB Serif"', sans: '{px}px "FB Sans"', bold: '600 {px}px "FB Sans"' }
const OP_COLOR = { ink: INK, soft: SOFT, accent: ACCENT, faint: COLORS.soft }

/** The legend's laid out list, drawn with the canvas's pen at x, y. */
export function drawLegendOps(x: CanvasRenderingContext2D, laid: LaidOutLegend, left: number, top: number) {
  x.save()
  x.translate(left, top)
  for (const op of laid.ops) drawLegendOp(x, op)
  x.restore()
}
function drawLegendOp(x: CanvasRenderingContext2D, op: LegendOp) {
  if (op.k === 'box') { const path = new Path2D(boxPath(op.x, op.y, op.w, op.h, op.r)); x.fillStyle = KEY_BOX.fill; x.fill(path); x.strokeStyle = KEY_BOX.stroke; x.lineWidth = op.r / 8; x.setLineDash([]); x.stroke(path) }
  else if (op.k === 'text') { x.font = CANVAS_FONT[op.face].replace('{px}', String(op.size)); x.fillStyle = OP_COLOR[op.color]; x.fillText(op.text, op.x, op.y) }
  else if (op.k === 'dot') { x.fillStyle = op.color; x.beginPath(); x.arc(op.x, op.y, op.r, 0, 2 * Math.PI); x.fill() }
  else if (op.k === 'marker') drawMark(x, op.mark, op.x, op.y, op.r)
  else {
    x.save()
    x.translate(op.x, op.y); x.scale(op.scale, op.scale); x.translate(-op.origin[0], -op.origin[1])
    x.lineCap = 'round'; x.lineJoin = 'round'
    for (const sh of op.shapes) {
      const path = new Path2D(sh.d)
      if (sh.fill) { x.fillStyle = sh.fill; x.fill(path) }
      if (sh.stroke) { x.strokeStyle = sh.stroke; x.lineWidth = sh.width ?? 1; x.setLineDash(sh.dash ?? []); x.stroke(path) }
    }
    x.restore()
  }
}

function drawTie(x: CanvasRenderingContext2D, tie: PrintTie) {
  x.save()
  x.strokeStyle = tie.color; x.fillStyle = tie.color; x.lineCap = 'round'; x.lineJoin = 'round'
  for (const { d, width, dash } of tie.strokes) {
    x.lineWidth = width; x.setLineDash(dash ?? []); x.stroke(new Path2D(d))
  }
  for (const d of tie.fills) x.fill(new Path2D(d))
  if (tie.stubLabel && tie.stubAt) {
    const { x: cx, y: cy } = tie.stubAt
    x.font = '12px "FB Sans"'; x.textAlign = 'center'
    const w = Math.min(TIE_STUB_TEXT, x.measureText(tie.stubLabel).width) + 8
    x.fillStyle = PAPER; x.fillRect(cx - w / 2, cy - 8, w, 16)
    x.fillStyle = tie.color; x.fillText(tie.stubLabel, cx, cy + 4, TIE_STUB_TEXT)
  }
  x.restore()
}

export async function chartToPng({ layout, persons, title, subtitle, hiddenLabel, madeWith, onProgress, marks, ties, plan, wanted = 3, background = 'paper', photos = true, dates = true }: ImageInput): Promise<Blob> {
  await loadPrintFonts()
  const { x: bx, y: by, w: bw } = layout.bounds
  const picture = plan ?? { width: Math.max(bw, 420), height: layout.bounds.h, chartAt: { x: (Math.max(bw, 420) - bw) / 2, y: 0 }, legend: null, legendBox: null, placement: 'none' as const }
  const s = imageScale(picture.width, picture.height, wanted)
  const canvas = document.createElement('canvas')
  const { w: W, h: H } = imageBox(picture.width, picture.height)
  canvas.width = Math.ceil(W * s)
  canvas.height = Math.ceil(H * s)
  const x = canvas.getContext('2d')
  if (!x) throw new Error('too-large')
  if (background !== 'none') { x.fillStyle = background === 'white' ? '#ffffff' : PAPER; x.fillRect(0, 0, canvas.width, canvas.height) }
  x.scale(s, s)

  // Whose family this is, so it still says so when forwarded: the mark, the name, what part and when.
  x.save()
  x.translate(MARGIN, MARGIN - 6)
  x.scale(44 / 64, 44 / 64)
  x.fillStyle = INK; x.fill(new Path2D(FIRST))
  x.fillStyle = ACCENT; x.fill(new Path2D(SECOND))
  x.restore()
  x.fillStyle = INK
  x.font = '600 26px "FB Serif"'
  x.fillText(title, MARGIN + 58, MARGIN + 16, W - 2 * MARGIN - 58)
  x.fillStyle = SOFT
  x.font = '13px "FB Sans"'
  x.fillText(subtitle, MARGIN + 58, MARGIN + 36, W - 2 * MARGIN - 58)
  x.strokeStyle = '#e3dccd'
  x.lineWidth = 1
  x.beginPath(); x.moveTo(MARGIN, MARGIN + HEADER - 14); x.lineTo(W - MARGIN, MARGIN + HEADER - 14); x.stroke()
  x.fillStyle = SOFT
  x.font = '11px "FB Sans"'
  x.textAlign = 'right'
  x.fillText(madeWith, W - MARGIN, H - MARGIN / 2)
  x.textAlign = 'start'
  x.translate(MARGIN + picture.chartAt.x - bx, MARGIN + HEADER + picture.chartAt.y - by)

  x.strokeStyle = LINE
  x.lineCap = 'round'
  for (const e of layout.edges) {
    x.lineWidth = 1.3
    x.setLineDash(LINE_DASH[e.style] ?? [])
    x.stroke(new Path2D(e.path))
  }
  x.setLineDash([])
  for (const u of layout.unions) {
    const civil = u.union.kind === 'civil', end = unionEnd(u.union)
    x.lineWidth = 1.8
    x.setLineDash(civil ? CIVIL_DASH : [])
    x.stroke(new Path2D(u.path))
    x.setLineDash([])
    x.fillStyle = civil ? PAPER : INK; x.strokeStyle = INK
    x.beginPath(); x.arc(u.x, u.y, 4, 0, 2 * Math.PI); x.fill()
    if (civil) { x.lineWidth = 1.3; x.stroke() }
    if (end === 'divorced' || end === 'separated') { x.lineWidth = 1.75; x.strokeStyle = INK; x.stroke(new Path2D(endMarks(...u.endAt, end === 'separated' ? 1 : 2))) }
    x.strokeStyle = LINE
  }
  for (const tie of ties ?? []) drawTie(x, tie)

  const byId = new Map(persons.map((p) => [p.id, p]))
  const cards = [...layout.cards.values()]
  for (const [i, c] of cards.entries()) {
    const p = byId.get(c.id)
    if (!p) continue
    const cy = c.y + AVATAR_CY
    x.fillStyle = '#fff'
    x.strokeStyle = RINGS[p.sex] ?? RINGS.U
    x.lineWidth = 2.2
    x.beginPath(); x.arc(c.x, cy, AVATAR + 3, 0, 2 * Math.PI); x.fill(); x.stroke()
    try {
      const img = await squarePortrait(p, Math.ceil(2 * AVATAR * s), photos)
      x.save()
      x.beginPath(); x.arc(c.x, cy, AVATAR, 0, 2 * Math.PI); x.clip()
      x.drawImage(img, c.x - AVATAR, cy - AVATAR, 2 * AVATAR, 2 * AVATAR)
      x.restore()
    } catch {
      // A photo that will not load leaves the plain circle.
    }
    // Paper under each line of text, so a line to a parent does not cross a name.
    let y = cy + AVATAR + 13
    const lines: { text: string; y: number; px: number; font: string; color: string }[] = []
    const add = (value: string, font: string, px: number, leading: number, color: string) => {
      x.font = font
      for (const text of wrapText(value, TEXT_MAX, (t) => x.measureText(t).width)) { y += px * leading; lines.push({ text, y, px, font, color }) }
    }
    add(p.hidden ? hiddenLabel : personName(p), `600 ${NAME_PX}px "FB Serif"`, NAME_PX, 1.2, INK)
    if (!p.hidden && dates) add(lifeYears(p), `${YEARS_PX}px "FB Sans"`, YEARS_PX, 1.3, SOFT)
    const around = marks?.byPerson.get(p.id)
    if (around?.shown.length) drawPill(x, around, c.x, cy)
    x.textAlign = 'center'
    for (const l of lines) {
      x.font = l.font
      const w = x.measureText(l.text).width + 4
      x.fillStyle = PAPER
      x.fillRect(c.x - w / 2, l.y - l.px, w, l.px * 1.3)
    }
    for (const l of lines) { x.font = l.font; x.fillStyle = l.color; x.fillText(l.text, c.x, l.y) }
    x.textAlign = 'start'
    if (i % 20 === 0) { onProgress?.(i, cards.length); await new Promise((r) => setTimeout(r)) }
  }
  if (picture.legend && picture.legendBox) {
    x.save()
    x.translate(-(MARGIN + picture.chartAt.x - bx), -(MARGIN + HEADER + picture.chartAt.y - by))
    drawLegendOps(x, picture.legend, MARGIN + picture.legendBox.x, MARGIN + HEADER + picture.legendBox.y)
    x.restore()
  }
  onProgress?.(cards.length, cards.length)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error('too-large')
  return blob
}
