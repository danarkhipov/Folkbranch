// The chart as a PDF, made in the browser: vector lines, real text and embedded fonts, so nothing goes to the
// server and nothing on the server has to hold the pictures in memory. Loaded only when someone prints.
import fontkit from '@pdf-lib/fontkit'
import { clip, closePath, endPath, lineTo, moveTo, PDFDocument, type PDFFont, type PDFImage, popGraphicsState, pushGraphicsState, rgb } from 'pdf-lib'
import { AVATAR_CY } from './graph/layout'
import type { Layout } from './graph/layout'
import { FIRST, SECOND } from './brand'
import { AVATAR, COLORS, MARK_ICON, MARK_R, cardText, markPill, caption, captionPaper, paperPortraitPx, PILL, pictureUrl, pillOf, RINGS as SHARED_RINGS, TIE_STUB_TEXT, type CardText, type MarkPicture, type PrintMark, type PrintMarks, type PrintTie } from './chart-style'
import { CIVIL_DASH, endMarks, LINE_DASH } from './legend-symbols'
import { alongOutline, avatarHalf, avatarInk, avatarOutline, type AvatarInk } from './chart-avatar'
import { GRID_W, sheetMarks, tileBlob, type SheetStyle } from './chart-sheet'
import { paperStrokes, scaleDash, yearAxis, yearMarkBox } from './graph/edge-paths'
import { META_PT, TITLE_PT } from './print-legend'
import { boxPath, KEY_BOX, type LaidOutLegend, type LegendOp } from './legend-layout'
import type { PDFPage } from 'pdf-lib'
import type { PrintPlan } from './graph/print-plan'
import { unionEnd, type Person } from './types'

// The same colours as the picture, in pdf-lib's terms.
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const INK = hex(COLORS.ink), SOFT = hex(COLORS.soft), LINE = hex(COLORS.line), ACCENT = hex(COLORS.accent)
const RINGS = Object.fromEntries(Object.entries(SHARED_RINGS).map(([k, v]) => [k, hex(v)])) as Record<string, ReturnType<typeof rgb>>
const fetchBytes = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}

/**
 * One marker's disc and icon at x, y in points, `r` its radius in points. An uploaded icon is the PNG lib/print-marks.ts
 * redrew it as, SVG and WebP too (a PDF holds neither); one that could not be redrawn prints as the plain tag.
 */
function drawMark(page: PDFPage, m: PrintMark, x: number, y: number, r: number, uploads: ReadonlyMap<MarkPicture, PDFImage>) {
  page.drawCircle({ x, y, size: r, color: hex(m.bg), borderColor: hex(m.border), borderWidth: r / 9 })
  const size = (MARK_ICON / MARK_R) * r, k = size / 24
  const upload = m.picture && uploads.get(m.picture)
  if (upload) return page.drawImage(upload, { x: x - size / 2, y: y - size / 2, width: size, height: size })
  for (const d of m.paths) page.drawSvgPath(d, { x: x - size / 2, y: y + size / 2, scale: k, borderColor: hex(m.fg), borderWidth: 2.25 * k, borderLineCap: 1 })
}

/**
 * A card's markers as the one pill at the portrait's right shoulder, as on the screen: up to three discs and, with more,
 * how many there are. x, y: the portrait's centre in points; `s` points to a chart unit.
 */
function drawPill(page: PDFPage, around: { shown: PrintMark[]; more: number }, x: number, y: number, s: number, font: PDFFont, uploads: ReadonlyMap<MarkPicture, PDFImage>) {
  const { shown, count } = pillOf(around)
  const text = count && printable(font, count)
  const pill = markPill(shown.length, text ? font.widthOfTextAtSize(text, PILL.countPx) : null)
  const { r } = pill, left = pill.x + 0.5, top = pill.y + 0.5, right = pill.x + pill.w - 0.5, bottom = pill.y + pill.h - 0.5, k = r - 0.5
  page.drawSvgPath(`M ${left + k} ${top} H ${right - k} A ${k} ${k} 0 0 1 ${right - k} ${bottom} H ${left + k} A ${k} ${k} 0 0 1 ${left + k} ${top} Z`, { x, y, scale: s, color: hex(PILL.paper), borderColor: hex(PILL.border), borderWidth: s })
  shown.forEach((m, i) => {
    const d = pill.discs[i]
    page.drawCircle({ x: x + d.cx * s, y: y - d.cy * s, size: (PILL.dot + 1.5) * s, color: hex(PILL.paper) })
    drawMark(page, m, x + d.cx * s, y - d.cy * s, PILL.dot * s, uploads)
  })
  if (text && pill.count) page.drawText(text, { x: x + pill.count.x * s, y: y - (pill.count.cy + PILL.countPx * 0.36) * s, size: PILL.countPx * s, font, color: SOFT })
}

/** Text in a font's own letters: anything it lacks is left out rather than stopping the whole print. */
const printable = (font: PDFFont, text: string) => {
  const known = new Set(font.getCharacterSet())
  return [...text].filter((ch) => known.has(ch.codePointAt(0)!)).join('')
}

function drawTie(page: PDFPage, tie: PrintTie, x: number, y: number, scale: number) {
  const color = hex(tie.color)
  for (const { d, dash, width } of tie.strokes) page.drawSvgPath(d, { x, y, scale, borderColor: color, borderWidth: width * scale, borderLineCap: 1, borderDashArray: dash?.map((n) => n * scale) })
  for (const d of tie.fills) page.drawSvgPath(d, { x, y, scale, color })
}

/** One path of a portrait's frame, around its centre at x, y in points. */
const drawInk = (page: PDFPage, ink: AvatarInk, x: number, y: number, s: number) => page.drawSvgPath(ink.d, {
  x, y, scale: s, ...(ink.fill ? { color: hex(ink.fill) } : {}), ...(ink.stroke ? { borderColor: hex(ink.stroke), borderWidth: (ink.width ?? 1) * s, ...(ink.dash ? { borderDashArray: ink.dash.map((v) => v * s) } : {}) } : {}),
})

const LEGEND_INK = { ink: INK, soft: SOFT, accent: ACCENT, faint: SOFT }
/** The legend's laid out list, drawn with the PDF's pen: its top left corner at left, top (points, y up), one unit a point. */
function drawLegend(page: PDFPage, legend: LaidOutLegend, left: number, top: number, fonts: { serif: PDFFont; sans: PDFFont }, uploads: ReadonlyMap<MarkPicture, PDFImage>) {
  const draw = (op: LegendOp) => {
    const X = left + op.x, Y = top - op.y
    if (op.k === 'box') page.drawSvgPath(boxPath(0, 0, op.w, op.h, op.r), { x: X, y: Y, scale: 1, color: hex(KEY_BOX.fill), borderColor: hex(KEY_BOX.stroke), borderWidth: op.r / 8 })
    else if (op.k === 'text') {
      const font = op.face === 'serif' ? fonts.serif : fonts.sans
      page.drawText(printable(font, op.text), { x: X, y: Y, size: op.size, font, color: LEGEND_INK[op.color] })
    } else if (op.k === 'dot') page.drawCircle({ x: X, y: Y, size: op.r, color: hex(op.color) })
    else if (op.k === 'marker') drawMark(page, op.mark, X, Y, op.r, uploads)
    else {
      const k = op.scale
      for (const sh of op.shapes) {
        page.drawSvgPath(sh.d, {
          x: X - op.origin[0] * k, y: Y + op.origin[1] * k, scale: k,
          ...(sh.fill ? { color: hex(sh.fill) } : {}),
          ...(sh.stroke ? { borderColor: hex(sh.stroke), borderWidth: (sh.width ?? 1) * k, borderLineCap: 1, ...(sh.dash ? { borderDashArray: sh.dash.map((n) => n * k) } : {}) } : {}),
        })
      }
    }
  }
  for (const op of legend.ops) draw(op)
}

function drawGround(page: PDFPage, plan: PrintPlan, ground: SheetStyle, grain: PDFImage | null | undefined) {
  const s = plan.scale
  page.drawRectangle({ x: 0, y: 0, width: plan.widthPt, height: plan.heightPt, color: hex(ground.paper) })
  if (grain) {
    // At the chart's scale, as on the screen; on a vast sheet larger, a few hundred of them at most.
    let side = ground.tile!.side * s
    while ((plan.widthPt / side) * (plan.heightPt / side) > 400) side *= 2
    // Each a hair larger than its place, so that no seam of the paper under it is seen between two.
    for (let x = 0; x < plan.widthPt; x += side) for (let y = plan.heightPt; y > 0; y -= side) page.drawImage(grain, { x, y: y - side, width: side + 0.2, height: side + 0.2 })
  }
  const d = sheetMarks(ground, 0, 0, plan.widthPt / s, plan.heightPt / s), mark = hex(ground.ink)
  // pdf-lib overflows the call stack on one very long path (a dotted A3 sheet has tens of thousands of dots): the pattern
  // goes in pieces of whole sub-paths, each a moveto, so the picture is the same.
  const parts = d ? d.split(/(?=M)/) : []
  for (let i = 0; i < parts.length; i += 256) {
    page.drawSvgPath(parts.slice(i, i + 256).join(''), { x: 0, y: plan.heightPt, scale: s, ...(ground.pattern === 'dots' ? { color: mark } : { borderColor: mark, borderWidth: GRID_W * s }) })
  }
}

/** The paper's grain as a JPEG; null where there is no canvas to turn it on. */
async function tileJpeg(sheet: SheetStyle): Promise<Uint8Array | null> {
  const blob = await tileBlob(sheet)
  if (!blob || typeof createImageBitmap === 'undefined') return null
  const tile = await createImageBitmap(blob)
  if (typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(tile.width, tile.height)
    c.getContext('2d')!.drawImage(tile, 0, 0)
    return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer())
  }
  const c = document.createElement('canvas')
  c.width = tile.width; c.height = tile.height
  c.getContext('2d')!.drawImage(tile, 0, 0)
  const out = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.92))
  return out && new Uint8Array(await out.arrayBuffer())
}

export interface PrintInput {
  layout: Layout
  persons: Person[]
  plan: PrintPlan
  title: string
  sheetLabel: (sheet: number, of: number, row: number, col: number) => string
  hiddenLabel: string
  /** Cards drawn out of all (one sheet), or sheets out of all, then the writing of the finished file. */
  onProgress?: (done: number, total: number) => void
  onSave?: () => void
  /** Awaited between cards, so the page stays alive while it draws (lib/export/pace.ts). */
  pace?: () => Promise<void>
  /** A person's portrait at `px` as a JPEG; without one the card keeps its plain circle. */
  portrait?: (p: Person, px: number) => Uint8Array | string | undefined | Promise<Uint8Array | string | undefined>
  /** The names and years under the portraits, when the page has written them already. */
  texts?: ReadonlyMap<string, CardText>
  /** Genogram markers around the portraits, and the relationship lines. */
  marks?: PrintMarks
  ties?: PrintTie[]
  /** The key, in points, laid out by lib/legend-layout.ts, and its box on the page (from the top left corner): drawn on every sheet. */
  legend?: LaidOutLegend | null
  legendBox?: { x: number; y: number; w: number; h: number } | null
  /** Taped sheets: the key on every sheet, or on the first only. */
  legendOn?: 'every' | 'first'
  /** The title block at the top of a one-sheet page, when it is on. */
  block?: { name: string; meta: string; scale: number } | null
  dates?: boolean
  /** The archive's own paper behind the chart, when it is wanted on the page. */
  sheet?: SheetStyle
}

export async function chartToPdf({ layout, persons, plan, title, sheetLabel, hiddenLabel, onProgress, onSave, pace, portrait, texts, marks, ties, legend, legendBox, legendOn = 'every', block, dates = true, sheet: ground }: PrintInput) {
  const paper = ground ? hex(ground.paper) : rgb(1, 1, 1)
  const ink = paperStrokes(layout.style), frame = layout.style.avatar
  const lineInk = ink.lineColor ? hex(ink.lineColor) : LINE, unionInk = ink.unionColor ? hex(ink.unionColor) : LINE, dotInk = ink.dotColor ? hex(ink.dotColor) : INK
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(title)
  pdf.setCreator('Folkbranch')
  const [serifBytes, sansBytes] = await Promise.all([fetchBytes('/fonts/Literata-SemiBold.ttf'), fetchBytes('/fonts/GolosText-Regular.ttf')])
  const serif = await pdf.embedFont(serifBytes, { subset: true })
  const sans = await pdf.embedFont(sansBytes, { subset: true })

  // A PDF holds no WebP: the grain goes in once as a JPEG, however many times it is laid on the sheets.
  const grain = ground && await tileJpeg(ground).then((bytes) => bytes && pdf.embedJpg(bytes)).catch(() => null)
  const px = paperPortraitPx(plan.scale)
  const pictures = new Map<string, PDFImage>()
  for (const p of persons) {
    if (!layout.cards.has(p.id)) continue
    try {
      const jpeg = await portrait?.(p, px)
      if (jpeg) pictures.set(p.id, await pdf.embedJpg(jpeg))
    } catch {
      // A missing photo leaves a plain circle.
    }
    await pace?.()
  }

  // Each uploaded marker icon once, however many cards carry it.
  const uploads = new Map<MarkPicture, PDFImage>()
  const drawn = [...(marks?.byPerson.values() ?? [])].flatMap((v) => v.shown).concat((legend?.ops ?? []).flatMap((op) => (op.k === 'marker' ? [op.mark] : [])))
  for (const c of new Set(drawn.flatMap((m) => (m.picture ? [m.picture] : [])))) {
    try {
      uploads.set(c, await pdf.embedPng(pictureUrl(c)))
    } catch {
      // Left out: the marker prints with the plain tag.
    }
  }

  const byId = new Map(persons.map((p) => [p.id, p]))
  const total = plan.sheets.length
  const pills: (() => void)[] = []
  // One sheet counts its cards as they are drawn; many sheets count the sheets.
  let drawnCards = 0
  for (const [index, sheet] of plan.sheets.entries()) {
    const page = pdf.addPage([plan.widthPt, plan.heightPt])
    const s = plan.scale
    const ox = plan.area.x - sheet.x0 * s
    const oy = plan.heightPt - plan.area.y + sheet.y0 * s
    const X = (x: number) => ox + x * s
    const Y = (y: number) => oy - y * s
    const seen = (b: [number, number, number, number]) => b[2] >= sheet.x0 - 4 && b[0] <= sheet.x1 + 4 && b[3] >= sheet.y0 - 4 && b[1] <= sheet.y1 + 4

    if (ground) drawGround(page, plan, ground, grain)
    // Lines end at the sheet's own cut, not at the edge of the paper.
    const left = X(sheet.x0), right = X(sheet.x1), top = Y(sheet.y0), bottom = Y(sheet.y1)
    page.pushOperators(pushGraphicsState(), moveTo(left, bottom), lineTo(right, bottom), lineTo(right, top), lineTo(left, top), closePath(), clip(), endPath())
    for (const m of yearAxis(layout, COLORS.soft)) {
      if (!seen(yearMarkBox(m))) continue
      const color = hex(m.color)
      if (m.k === 'line') page.drawLine({ start: { x: X(m.x), y: Y(m.y1) }, end: { x: X(m.x), y: Y(m.y2) }, thickness: Math.max(s, 0.35), color, dashArray: m.dash.map((d) => d * s) })
      else if (m.k === 'dot') page.drawCircle({ x: X(m.x), y: Y(m.y), size: m.r * s, color })
      else { const size = m.px * s; page.drawText(m.text, { x: X(m.x) - sans.widthOfTextAtSize(m.text, size) / 2, y: Y(m.y), size, font: sans, color }) }
    }
    for (const e of layout.edges) {
      if (seen(e.box)) page.drawSvgPath(e.path, { x: ox, y: oy, scale: s, borderColor: lineInk, borderWidth: Math.max(0.35, ink.line * s), borderLineCap: e.style === 'assumed' ? 1 : 0, ...(LINE_DASH[e.style] ? { borderDashArray: scaleDash(LINE_DASH[e.style], layout.style)!.map((n) => n * s) } : {}) })
    }
    for (const u of layout.unions) {
      if (!seen(u.box)) continue
      const civil = u.union.kind === 'civil', end = unionEnd(u.union)
      page.drawSvgPath(u.path, { x: ox, y: oy, scale: s, borderColor: unionInk, borderWidth: Math.max(0.4, ink.union * s), ...(civil ? { borderDashArray: scaleDash(CIVIL_DASH, layout.style)!.map((n) => n * s) } : {}) })
      if (u.hasChildren && ink.dotR) page.drawCircle({ x: X(u.x), y: Y(u.y), size: ink.dotR * s, color: civil ? paper : dotInk, ...(civil ? { borderColor: dotInk, borderWidth: ink.dotRing * s } : {}) })
      if (end === 'divorced' || end === 'separated') page.drawSvgPath(endMarks(...u.endAt, end === 'separated' ? 1 : 2, ink.endScale), { x: ox, y: oy, scale: s, borderColor: INK, borderWidth: Math.max(0.4, ink.endWidth * s), borderLineCap: 1 })
    }
    for (const tie of ties ?? []) {
      if (tie.box && !seen(tie.box)) continue
      drawTie(page, tie, ox, oy, s)
      if (tie.stubLabel && tie.stubAt) {
        const size = 9, max = Math.max(32, TIE_STUB_TEXT * s)
        const widthOf = (text: string) => sans.widthOfTextAtSize(text, size)
        let label = printable(sans, tie.stubLabel)
        if (widthOf(label) > max) {
          const chars = [...label]
          while (widthOf(`${chars.join('')}…`) > max && chars.length) chars.pop()
          label = `${chars.join('')}…`
        }
        const width = widthOf(label)
        const cx = X(tie.stubAt.x), cy = Y(tie.stubAt.y)
        page.drawRectangle({ x: cx - width / 2 - 3, y: cy - 6, width: width + 6, height: 12, color: paper })
        page.drawText(label, { x: cx - width / 2, y: cy - 3, size, font: sans, color: hex(tie.color) })
      }
    }
    for (const c of layout.cards.values()) {
      if (c.x < sheet.x0 || c.x >= sheet.x1 || c.y < sheet.y0 - 1 || c.y >= sheet.y1) continue
      const p = byId.get(c.id)
      if (!p) continue
      if (total === 1) onProgress?.(++drawnCards, layout.cards.size)
      await pace?.()
      const cy = Y(c.y + AVATAR_CY)
      const framed = frame && avatarInk(frame, frame.color ?? SHARED_RINGS[p.sex] ?? SHARED_RINGS.U)
      if (framed) for (const part of [...framed.under, { d: avatarOutline(frame), fill: COLORS.avatarBack }]) drawInk(page, part, X(c.x), cy, s)
      else page.drawCircle({ x: X(c.x), y: cy, size: (AVATAR + 3) * s, color: rgb(1, 1, 1), borderColor: RINGS[p.sex] ?? RINGS.U, borderWidth: 2.2 * s })
      const pic = pictures.get(c.id)
      if (pic && frame) {
        const r = avatarHalf(frame) * s
        const [first, ...rest] = alongOutline(frame, 0, 96).points.map((q) => [X(c.x) + q.x * s, cy - q.y * s] as const)
        page.pushOperators(pushGraphicsState(), moveTo(...first), ...rest.map((q) => lineTo(...q)), closePath(), clip(), endPath())
        page.drawImage(pic, { x: X(c.x) - r, y: cy - r, width: 2 * r, height: 2 * r })
        page.pushOperators(popGraphicsState())
      } else if (pic) {
        // A round portrait: a polygon close enough to a circle at any size this prints.
        const r = AVATAR * s, steps = 48
        page.pushOperators(pushGraphicsState(), moveTo(X(c.x) + r, cy), ...Array.from({ length: steps }, (_, i) => lineTo(X(c.x) + r * Math.cos(((i + 1) / steps) * 2 * Math.PI), cy + r * Math.sin(((i + 1) / steps) * 2 * Math.PI))), closePath(), clip(), endPath())
        page.drawImage(pic, { x: X(c.x) - r, y: cy - r, width: 2 * r, height: 2 * r })
        page.pushOperators(popGraphicsState())
      }
      if (framed) for (const part of framed.over) drawInk(page, part, X(c.x), cy, s)
      const said = texts?.get(p.id) ?? cardText(p, hiddenLabel, dates)
      const safe = { name: printable(serif, said.name), years: printable(sans, said.years) }
      const { lines, w, h } = caption(safe, layout.compact, serif, sans, (font, px, t) => font.widthOfTextAtSize(t, px))
      const top = c.y + AVATAR_CY + AVATAR + 10
      page.drawSvgPath(`M8 0 H${w - 8} a8 8 0 0 1 8 8 V${h - 8} a8 8 0 0 1 -8 8 H8 a8 8 0 0 1 -8 -8 V8 a8 8 0 0 1 8 -8 Z`, { x: X(c.x - w / 2), y: Y(top), scale: s, color: hex(captionPaper(ground?.paper ?? '#ffffff')) })
      const around = marks?.byPerson.get(p.id)
      // Drawn after the sheet's cut is lifted: the pill reaches past the card, and stays whole on the card's sheet.
      if (around?.shown.length) pills.push(() => drawPill(page, around, X(c.x), cy, s, sans, uploads))
      for (const l of lines) page.drawText(l.text, { x: X(c.x - l.width / 2), y: Y(top + l.y), size: l.size * s, font: l.font, color: hex(l.color) })
    }
    page.pushOperators(popGraphicsState())
    for (const draw of pills.splice(0)) draw()
    if (legend && legendBox && (legendOn === 'every' || index === 0)) drawLegend(page, legend, legendBox.x, plan.heightPt - legendBox.y, { serif, sans }, uploads)

    if (block) {
      const t = TITLE_PT * block.scale, m = META_PT * block.scale
      page.drawText(printable(serif, block.name), { x: plan.marginPt, y: plan.heightPt - plan.marginPt - t, size: t, font: serif, color: INK })
      page.drawText(printable(sans, block.meta), { x: plan.marginPt, y: plan.heightPt - plan.marginPt - t * 1.25 - m * 1.2, size: m, font: sans, color: SOFT })
    }
    // What this sheet is, and where to glue it.
    // The app's mark before the family's name, so a sheet on the wall says whose it is and where it came from.
    const label = printable(sans, total > 1 ? sheetLabel(index + 1, total, sheet.row + 1, sheet.col + 1) : title)
    // One sheet carries the name large, in the serif; a sheet of many only needs to say where it goes.
    const one = total === 1, mark = one ? 16 : 10, size = one ? 12 : 7, at = plan.marginPt / 3
    page.drawSvgPath(FIRST, { x: plan.marginPt, y: at + mark * 0.8, scale: mark / 64, color: INK })
    page.drawSvgPath(SECOND, { x: plan.marginPt, y: at + mark * 0.8, scale: mark / 64, color: ACCENT })
    page.drawText(one ? printable(serif, label) : label, { x: plan.marginPt + mark + 5, y: at, size, font: one ? serif : sans, color: one ? INK : SOFT })
    if (total > 1) {
      const tick = 8
      for (const [cx, cy] of [[left, top], [right, top], [left, bottom], [right, bottom]] as const) {
        page.drawLine({ start: { x: cx - tick, y: cy }, end: { x: cx + tick, y: cy }, thickness: 0.3, color: SOFT })
        page.drawLine({ start: { x: cx, y: cy - tick }, end: { x: cx, y: cy + tick }, thickness: 0.3, color: SOFT })
      }
    }
    if (total > 1) onProgress?.(index + 1, total)
    await pace?.()
  }
  onSave?.()
  return pdf.save()
}
