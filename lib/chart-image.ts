// The chart as one picture, made in the browser: a relative can open it on a phone or print it without the app.
// Drawn from the same layout as the PDF, at a scale where the smallest text, the years, is still crisp when zoomed.
import { AVATAR_CY, type Layout } from './graph/layout'
import { unionEnd, type Person } from './types'
import { FIRST, SECOND } from './brand'
import { AVATAR, COLORS, MARK_ICON, MARK_R, cardText, markPill, caption, captionPaper, PILL, pillOf, RINGS, TIE_STUB_TEXT, type PrintMark, type CardText, type PrintMarks, type PrintTie } from './chart-style'
import { CIVIL_DASH, endMarks, LINE_DASH } from './legend-symbols'
import { avatarHalf, avatarInk, avatarOutline, type AvatarInk, type AvatarStyle } from './chart-avatar'
import { GRID_W, sheetMarks, tileBlob, type SheetStyle } from './chart-sheet'
import { paperStrokes, scaleDash, yearAxis } from './graph/edge-paths'
import { boxPath, KEY_BOX, type LaidOutLegend, type LegendOp } from './legend-layout'
import type { PicturePlan } from './print-legend'
import { loadPrintFonts } from './print-fonts'

const { ink: INK, soft: SOFT, line: LINE, paper: PAPER, accent: ACCENT } = COLORS
export const MARGIN = 40, HEADER = 72, FOOTER = 28
/** Air between the header's rule and the chart: without it the first row and its markers all but touch the rule. */
export const AIR = 16

// Browsers refuse canvases past these: Chrome near 268 Mpx, Safari on phones near 16.7 Mpx, every one past 16 384 px a side.
const MAX_SIDE = 16_384
const MAX_AREA = 16_000_000

/** How much the layout is enlarged: 3× (300 dpi) when it fits, less for a very large family, never under 1×. */
export function imageScale(width: number, height: number, wanted = 3) {
  const { w, h } = imageBox(width, height)
  return Math.max(1, Math.min(wanted, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h))))
}

/** The picture before scaling: the chart and its key (`width` × `height`, as lib/print-legend.ts planPicture made them), a header with the family's name, a footer and margins. */
export const imageBox = (width: number, height: number) => ({ w: width + 2 * MARGIN, h: height + 2 * MARGIN + HEADER + AIR + FOOTER })

/** The picture's size in pixels, as the browser will make it; `wanted` is dpi / 100. */
export const imagePixels = (width: number, height: number, wanted = 3) => {
  const { w, h } = imageBox(width, height), s = imageScale(width, height, wanted)
  return { w: Math.round(w * s), h: Math.round(h * s), scale: s, lowered: s < wanted - 0.001 }
}

/** A part of a drawing in the drawing's own units (a chart unit in the picture, a point on the printed sheets). */
export interface DrawingView { x: number; y: number; w: number; h: number }

export interface ImageInput {
  layout: Layout; persons: Person[]; title: string; subtitle: string; hiddenLabel: string; madeWith: string
  /** Cards drawn out of all, then the encoding of the finished picture. */
  onProgress?: (done: number, total: number) => void
  onEncode?: () => void
  /** Awaited between cards, so the page stays alive while it draws (lib/export/pace.ts). */
  pace?: () => Promise<void>
  /** A person's portrait at `px`; without one the card keeps its plain circle. */
  portrait?: (p: Person, px: number) => CanvasImageSource | undefined | Promise<CanvasImageSource | undefined>
  /** The names and years under the portraits, when the page has written them already. */
  texts?: ReadonlyMap<string, CardText>
  createCanvas?: () => HTMLCanvasElement | OffscreenCanvas
  /** Genogram markers and their legend, as the chart's layers chose them. */
  marks?: PrintMarks
  ties?: PrintTie[]
  /** The key and where it and the chart stand (lib/print-legend.ts planPicture), in this picture's own units. */
  plan?: PicturePlan
  /** Pixels a chart unit is drawn in: dpi / 100. */
  wanted?: number
  /** Exactly this many pixels a unit instead, under 1 too: the small drawing of the preview. */
  scale?: number
  /** Only this part of the picture (its own units, from the top left corner of the whole), drawn at `scale`: the preview looked at closely. */
  view?: DrawingView
  /** White, the tone of old paper, or none at all. */
  background?: 'white' | 'paper' | 'none' | 'color'
  /** The archive's own paper, when it chose one and `background` is 'paper'. */
  sheet?: SheetStyle
  backgroundColor?: string
  texture?: 'none' | 'linen' | 'speckle'
  format?: 'png' | 'jpeg' | 'webp'
  quality?: number
  /** The chart's layer: years under the name. */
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
    x.drawImage(m.picture as CanvasImageSource, cx - size / 2, cy - size / 2, size, size)
    return
  }
  x.save()
  x.translate(cx - size / 2, cy - size / 2)
  x.scale(size / 24, size / 24)
  x.strokeStyle = m.fg; x.lineWidth = 2.25; x.lineCap = 'round'; x.lineJoin = 'round'
  for (const d of m.paths) x.stroke(new Path2D(d))
  x.restore()
}

/**
 * A square picture as a disc of radius `r` at cx, cy. The disc is filled with the picture rather than the picture clipped to
 * the disc: a canvas in a worker leaves a clip's edge jagged, and a fill's edge is smooth everywhere.
 */
function drawRound(x: CanvasRenderingContext2D, img: CanvasImageSource, cx: number, cy: number, r: number, frame?: AvatarStyle) {
  const pattern = x.createPattern(img, 'no-repeat')
  if (!pattern) return
  const side = (img as { width: number }).width
  x.save()
  x.translate(cx - r, cy - r)
  x.scale((2 * r) / side, (2 * r) / side)
  x.fillStyle = pattern
  if (frame) x.fill(new Path2D(avatarOutline(frame, 0, { k: side / (2 * r), cx: side / 2, cy: side / 2 })))
  else { x.beginPath(); x.arc(side / 2, side / 2, side / 2, 0, 2 * Math.PI); x.fill() }
  x.restore()
}

/** The paths of a portrait's frame, around its centre. */
function drawInk(x: CanvasRenderingContext2D, inks: AvatarInk[], cx: number, cy: number) {
  x.save()
  x.translate(cx, cy)
  x.lineCap = 'butt'
  for (const ink of inks) {
    const path = new Path2D(ink.d)
    if (ink.fill) { x.fillStyle = ink.fill; x.fill(path) }
    if (ink.stroke) { x.strokeStyle = ink.stroke; x.lineWidth = ink.width ?? 1; x.setLineDash(ink.dash ?? []); x.stroke(path) }
  }
  x.restore()
}

/** The archive's paper and its pattern over a box, as the screen has them. */
export async function drawSheet(x: CanvasRenderingContext2D, sheet: SheetStyle, left: number, top: number, w: number, h: number) {
  x.fillStyle = sheet.paper
  x.fillRect(left, top, w, h)
  const blob = await tileBlob(sheet)
  const tile = blob && await createImageBitmap(blob).catch(() => null), grain = tile && x.createPattern(tile, 'repeat')
  if (tile && grain) {
    // Laid in whole pixels, never stretched smoothly: the same few shades then repeat exactly, and a PNG packs them. A grain
    // spread over in-between shades made the file eight times as heavy.
    const at = x.getTransform(), m = Math.max(1, Math.round((sheet.tile!.side * at.a) / tile.width))
    x.save()
    x.imageSmoothingEnabled = false
    x.setTransform(m, 0, 0, m, Math.round(at.e + left * at.a), Math.round(at.f + top * at.d))
    x.fillStyle = grain
    x.fillRect(0, 0, Math.ceil((w * at.a) / m), Math.ceil((h * at.d) / m))
    x.restore()
    tile.close()
  }
  const d = sheetMarks(sheet, left, top, w, h)
  if (!d) return
  if (sheet.pattern === 'dots') { x.fillStyle = sheet.ink; x.fill(new Path2D(d)) }
  else { x.save(); x.strokeStyle = sheet.ink; x.lineWidth = GRID_W; x.stroke(new Path2D(d)); x.restore() }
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

function drawTie(x: CanvasRenderingContext2D, tie: PrintTie, paper: string) {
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
    x.fillStyle = paper; x.fillRect(cx - w / 2, cy - 8, w, 16)
    x.fillStyle = tie.color; x.fillText(tie.stubLabel, cx, cy + 4, TIE_STUB_TEXT)
  }
  x.restore()
}

export interface ChartDrawing {
  layout: Layout; persons: Person[]; hiddenLabel: string
  marks?: PrintMarks; ties?: PrintTie[]; texts?: ReadonlyMap<string, CardText>; dates?: boolean
  portrait?: (p: Person, px: number) => CanvasImageSource | undefined | Promise<CanvasImageSource | undefined>
  portraitPx: number
  /** What lies behind the names, so a line does not cross one. */
  paper: string
  /** The thinnest a line may be, in chart units: on a small drawing of a large family it would vanish. */
  hair?: number
  /** Only these cards (a printed sheet draws its own). */
  only?: (card: { x: number; y: number }) => boolean
  /** Markers pills are collected here to be drawn after a sheet's cut is lifted. */
  later?: (() => void)[]
  onProgress?: (done: number, total: number) => void
  pace?: () => Promise<void>
}

/** The chart itself, in its own units: lines, then each person's portrait, names, years and markers. */
export async function drawChart(x: CanvasRenderingContext2D, { layout, persons, hiddenLabel, marks, ties, texts, dates = true, portrait, portraitPx, paper, hair = 0, only, later, onProgress, pace }: ChartDrawing) {
  const ink = paperStrokes(layout.style), frame = layout.style.avatar
  x.save()
  x.textAlign = 'center'
  for (const m of yearAxis(layout, SOFT)) {
    x.fillStyle = m.color; x.strokeStyle = m.color
    if (m.k === 'line') { x.lineWidth = 1; x.setLineDash([...m.dash]); x.beginPath(); x.moveTo(m.x, m.y1); x.lineTo(m.x, m.y2); x.stroke() }
    else if (m.k === 'dot') { x.beginPath(); x.arc(m.x, m.y, m.r, 0, 2 * Math.PI); x.fill() }
    else { x.font = `${m.px}px "FB Sans"`; x.fillText(m.text, m.x, m.y) }
  }
  x.restore()
  x.strokeStyle = ink.lineColor ?? LINE
  x.lineCap = 'round'
  for (const e of layout.edges) {
    x.lineWidth = Math.max(hair, ink.line)
    x.setLineDash(scaleDash(LINE_DASH[e.style], layout.style) ?? [])
    x.stroke(new Path2D(e.path))
  }
  x.setLineDash([])
  const unionInk = ink.unionColor ?? LINE, dotInk = ink.dotColor ?? INK
  for (const u of layout.unions) {
    const civil = u.union.kind === 'civil', end = unionEnd(u.union)
    x.strokeStyle = unionInk
    x.lineWidth = Math.max(hair, ink.union)
    x.setLineDash(civil ? scaleDash(CIVIL_DASH, layout.style)! : [])
    x.stroke(new Path2D(u.path))
    x.setLineDash([])
    if (u.hasChildren && ink.dotR) {
      x.fillStyle = civil ? paper : dotInk; x.strokeStyle = dotInk
      x.beginPath(); x.arc(u.x, u.y, ink.dotR, 0, 2 * Math.PI); x.fill()
      if (civil) { x.lineWidth = ink.dotRing; x.stroke() }
    }
    if (end === 'divorced' || end === 'separated') { x.lineWidth = Math.max(hair, ink.endWidth); x.strokeStyle = INK; x.stroke(new Path2D(endMarks(...u.endAt, end === 'separated' ? 1 : 2, ink.endScale))) }
  }
  for (const tie of ties ?? []) drawTie(x, tie, paper)

  const byId = new Map(persons.map((p) => [p.id, p]))
  const cards = [...layout.cards.values()]
  for (const [i, c] of cards.entries()) {
    const p = byId.get(c.id)
    if (!p || (only && !only(c))) continue
    const cy = c.y + AVATAR_CY
    const ring = RINGS[p.sex] ?? RINGS.U
    const framed = frame && avatarInk(frame, frame.color ?? ring)
    if (frame && framed) {
      drawInk(x, [...framed.under, { d: avatarOutline(frame), fill: COLORS.avatarBack }], c.x, cy)
    } else {
      x.fillStyle = '#fff'
      x.strokeStyle = ring
      x.lineWidth = 2.2
      x.beginPath(); x.arc(c.x, cy, AVATAR + 3, 0, 2 * Math.PI); x.fill(); x.stroke()
    }
    // A photo that will not load leaves the plain circle.
    const img = await portrait?.(p, portraitPx)
    if (img) drawRound(x, img, c.x, cy, frame ? avatarHalf(frame) : AVATAR, frame)
    if (framed) drawInk(x, framed.over, c.x, cy)
    const said = texts?.get(p.id) ?? cardText(p, hiddenLabel, dates)
    const fontAt = (font: string, px: number) => font.replace('{px}', String(px))
    const { lines, w, h } = caption(said, layout.compact, CANVAS_FONT.serif, CANVAS_FONT.sans, (font, px, t) => {
      x.font = fontAt(font, px)
      return x.measureText(t).width
    })
    const top = cy + AVATAR + 10
    x.fillStyle = captionPaper(paper)
    x.beginPath()
    x.roundRect(c.x - w / 2, top, w, h, 8)
    x.fill()
    const around = marks?.byPerson.get(p.id)
    if (around?.shown.length) {
      if (later) later.push(() => drawPill(x, around, c.x, cy))
      else drawPill(x, around, c.x, cy)
    }
    x.textAlign = 'center'
    for (const l of lines) { x.font = fontAt(l.font, l.size); x.fillStyle = l.color; x.fillText(l.text, c.x, top + l.y) }
    x.textAlign = 'start'
    onProgress?.(i + 1, cards.length)
    await pace?.()
  }
}

export type EncodedChart = { blob: Blob; mime: 'image/png' | 'image/jpeg' | 'image/webp'; extension: 'png' | 'jpg' | 'webp' }

/** Browser encoders may silently return PNG for an unsupported format. Name the download from the blob's real MIME. */
export async function encodeChartCanvas(canvas: HTMLCanvasElement | OffscreenCanvas, format: 'png' | 'jpeg' | 'webp', quality = 0.9): Promise<EncodedChart> {
  const requested = format === 'jpeg' ? 'image/jpeg' : `image/${format}`
  const wanted = format === 'png' ? undefined : Math.max(0, Math.min(1, quality))
  const blob = 'convertToBlob' in canvas
    ? await canvas.convertToBlob({ type: requested, quality: wanted }).catch(() => null)
    : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, requested, wanted))
  if (!blob) throw new Error('too-large')
  const actual = blob.type.toLowerCase()
  if (actual === 'image/png') return { blob, mime: 'image/png', extension: 'png' }
  if (actual === 'image/jpeg') return { blob, mime: 'image/jpeg', extension: 'jpg' }
  if (actual === 'image/webp') return { blob, mime: 'image/webp', extension: 'webp' }
  throw new Error('unsupported-image-format')
}

export async function chartToImage({ layout, persons, title, subtitle, hiddenLabel, madeWith, onProgress, onEncode, pace, portrait, texts, createCanvas = () => document.createElement('canvas'), marks, ties, plan, wanted = 3, scale, sheet, background = 'paper', backgroundColor = '#ffffff', texture = 'none', format = 'png', quality = 0.9, dates = true, view }: ImageInput): Promise<EncodedChart> {
  await loadPrintFonts()
  const { x: bx, y: by, w: bw } = layout.bounds
  const picture = plan ?? { width: Math.max(bw, 420), height: layout.bounds.h, chartAt: { x: (Math.max(bw, 420) - bw) / 2, y: 0 }, legend: null, legendBox: null, placement: 'none' as const }
  const s = scale ?? imageScale(picture.width, picture.height, wanted)
  const canvas = createCanvas()
  const { w: W, h: H } = imageBox(picture.width, picture.height)
  canvas.width = view ? Math.max(1, Math.round(view.w * s)) : Math.ceil(W * s)
  canvas.height = view ? Math.max(1, Math.round(view.h * s)) : Math.ceil(H * s)
  const x = canvas.getContext('2d') as CanvasRenderingContext2D | null
  if (!x) throw new Error('too-large')
  const ground = background === 'paper' ? sheet : undefined
  if (!ground && (background !== 'none' || format === 'jpeg')) {
    x.fillStyle = background === 'color' ? backgroundColor : background === 'paper' ? PAPER : '#ffffff'
    x.fillRect(0, 0, canvas.width, canvas.height)
  }
  // A part of the picture is the same drawing seen through a window: moved, not drawn differently, its paper and pattern too.
  const place = () => x.setTransform(s, 0, 0, s, view ? -view.x * s : 0, view ? -view.y * s : 0)
  if (ground) { x.save(); place(); await drawSheet(x, ground, 0, 0, W, H); x.restore() }
  if (texture !== 'none') {
    // A tiny repeating tile keeps texture cost independent of the exported pixel dimensions.
    const tile = createCanvas()
    tile.width = tile.height = 16
    const t = tile.getContext('2d') as CanvasRenderingContext2D | null
    if (t) {
      t.fillStyle = texture === 'linen' ? 'rgba(70,55,35,.035)' : 'rgba(70,55,35,.06)'
      if (texture === 'linen') { t.fillRect(2, 0, 1, 16); t.fillRect(0, 5, 16, 1) }
      else { t.fillRect(3, 4, 1, 1); t.fillRect(11, 12, 1, 1); t.fillRect(13, 2, 1, 1) }
      const pattern = x.createPattern(tile, 'repeat')
      if (pattern) { x.fillStyle = pattern; x.fillRect(0, 0, canvas.width, canvas.height) }
    }
  }
  place()

  // A compact product signature sits above the family's title: the mark and a line in the reader's own language ("Made with Folkbranch"), not a bare name.
  x.save()
  x.translate(MARGIN, MARGIN - 25)
  x.scale(18 / 64, 18 / 64)
  x.fillStyle = INK; x.fill(new Path2D(FIRST))
  x.fillStyle = ACCENT; x.fill(new Path2D(SECOND))
  x.restore()
  x.fillStyle = INK
  x.font = '600 12px "FB Serif"'
  x.fillText(madeWith || 'Folkbranch', MARGIN + 22, MARGIN - 11, W - 2 * MARGIN - 22)
  x.font = '600 26px "FB Serif"'
  x.fillText(title, MARGIN, MARGIN + 28, W - 2 * MARGIN)
  x.fillStyle = SOFT
  x.font = '13px "FB Sans"'
  x.fillText(subtitle, MARGIN, MARGIN + 48, W - 2 * MARGIN)
  x.strokeStyle = '#e3dccd'
  x.lineWidth = 1
  x.beginPath(); x.moveTo(MARGIN, MARGIN + HEADER - 14); x.lineTo(W - MARGIN, MARGIN + HEADER - 14); x.stroke()
  x.translate(MARGIN + picture.chartAt.x - bx, MARGIN + HEADER + AIR + picture.chartAt.y - by)

  await drawChart(x, { layout, persons, hiddenLabel, marks, ties, portrait, texts, dates, onProgress, pace, portraitPx: Math.ceil(2 * AVATAR * s), paper: ground?.paper ?? (background === 'color' ? backgroundColor : background === 'paper' ? PAPER : '#ffffff') })
  if (picture.legend && picture.legendBox) {
    x.save()
    x.translate(-(MARGIN + picture.chartAt.x - bx), -(MARGIN + HEADER + AIR + picture.chartAt.y - by))
    drawLegendOps(x, picture.legend, MARGIN + picture.legendBox.x, MARGIN + HEADER + AIR + picture.legendBox.y)
    x.restore()
  }
  onEncode?.()
  return encodeChartCanvas(canvas, format, quality)
}

/** Kept for existing PNG callers; format-aware downloads use chartToImage. */
export async function chartToPng(input: ImageInput): Promise<Blob> {
  return (await chartToImage({ ...input, format: 'png' })).blob
}
