// The chart as a PDF, made in the browser: vector lines, real text and embedded fonts, so nothing goes to the
// server and nothing on the server has to hold the pictures in memory. Loaded only when someone prints.
import fontkit from '@pdf-lib/fontkit'
import { clip, closePath, type Color, endPath, lineTo, moveTo, PDFDocument, type PDFFont, type PDFImage, popGraphicsState, pushGraphicsState, rgb } from 'pdf-lib'
import { AVATAR_CY } from './graph/layout'
import type { Layout } from './graph/layout'
import { FIRST, SECOND } from './brand'
import { AVATAR, COLORS, MARK_ICON, MARK_R, markPill, NAME_PX, PILL, pillOf, RINGS as SHARED_RINGS, squarePortrait, TEXT_MAX, TIE_STUB_TEXT, wrapText, YEARS_PX, type PrintMark, type PrintMarks, type PrintTie } from './chart-style'
import { CIVIL_DASH, endMarks, LINE_DASH } from './legend-symbols'
import { META_PT, TITLE_PT } from './print-legend'
import { boxPath, KEY_BOX, type LaidOutLegend, type LegendOp } from './legend-layout'
import type { PDFPage } from 'pdf-lib'
import type { PrintPlan } from './graph/print-plan'
import { lifeYears, personName, unionEnd, type Person } from './types'

// The same colours as the picture, in pdf-lib's terms.
const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const INK = hex(COLORS.ink), SOFT = hex(COLORS.soft), LINE = hex(COLORS.line), ACCENT = hex(COLORS.accent)
const RINGS = Object.fromEntries(Object.entries(SHARED_RINGS).map(([k, v]) => [k, hex(v)])) as Record<string, ReturnType<typeof rgb>>
const DPI = 200
const MAX_PX = 320

const fetchBytes = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}

/** A square portrait at the size paper needs: more would only make the file heavy. */
const portrait = async (p: Person, px: number, photo: boolean) => (await squarePortrait(p, px, photo)).toDataURL('image/jpeg', 0.86)

/**
 * One marker's disc and icon at x, y in points, `r` its radius in points. An uploaded icon is the PNG lib/print-marks.ts
 * redrew it as, SVG and WebP too (a PDF holds neither); one that could not be redrawn prints as the plain tag.
 */
function drawMark(page: PDFPage, m: PrintMark, x: number, y: number, r: number, uploads: ReadonlyMap<HTMLCanvasElement, PDFImage>) {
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
function drawPill(page: PDFPage, around: { shown: PrintMark[]; more: number }, x: number, y: number, s: number, font: PDFFont, uploads: ReadonlyMap<HTMLCanvasElement, PDFImage>) {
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

const LEGEND_INK = { ink: INK, soft: SOFT, accent: ACCENT, faint: SOFT }
/** The legend's laid out list, drawn with the PDF's pen: its top left corner at left, top (points, y up), one unit a point. */
function drawLegend(page: PDFPage, legend: LaidOutLegend, left: number, top: number, fonts: { serif: PDFFont; sans: PDFFont }, uploads: ReadonlyMap<HTMLCanvasElement, PDFImage>) {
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

export interface PrintInput {
  layout: Layout
  persons: Person[]
  plan: PrintPlan
  title: string
  sheetLabel: (sheet: number, of: number, row: number, col: number) => string
  hiddenLabel: string
  onProgress?: (done: number, total: number) => void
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
  photos?: boolean
  dates?: boolean
}

export async function chartToPdf({ layout, persons, plan, title, sheetLabel, hiddenLabel, onProgress, marks, ties, legend, legendBox, legendOn = 'every', block, photos = true, dates = true }: PrintInput) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  pdf.setTitle(title)
  pdf.setCreator('Folkbranch')
  const [serifBytes, sansBytes] = await Promise.all([fetchBytes('/fonts/Literata-SemiBold.ttf'), fetchBytes('/fonts/GolosText-Regular.ttf')])
  const serif = await pdf.embedFont(serifBytes, { subset: true })
  const sans = await pdf.embedFont(sansBytes, { subset: true })

  const px = Math.min(MAX_PX, Math.max(48, Math.ceil(((2 * AVATAR * plan.scale) / 72) * DPI)))
  const pictures = new Map<string, PDFImage>()
  for (const [i, p] of persons.entries()) {
    if (!layout.cards.has(p.id)) continue
    try {
      pictures.set(p.id, await pdf.embedJpg(await portrait(p, px, photos)))
    } catch {
      // A missing photo leaves a plain circle.
    }
    if (i % 20 === 0) {
      onProgress?.(i, persons.length)
      await new Promise((r) => setTimeout(r))
    }
  }

  // Each uploaded marker icon once, however many cards carry it.
  const uploads = new Map<HTMLCanvasElement, PDFImage>()
  const drawn = [...(marks?.byPerson.values() ?? [])].flatMap((v) => v.shown).concat((legend?.ops ?? []).flatMap((op) => (op.k === 'marker' ? [op.mark] : [])))
  for (const c of new Set(drawn.flatMap((m) => (m.picture ? [m.picture] : [])))) {
    try {
      uploads.set(c, await pdf.embedPng(c.toDataURL('image/png')))
    } catch {
      // Left out: the marker prints with the plain tag.
    }
  }

  const byId = new Map(persons.map((p) => [p.id, p]))
  const total = plan.sheets.length
  const pills: (() => void)[] = []
  plan.sheets.forEach((sheet, index) => {
    const page = pdf.addPage([plan.widthPt, plan.heightPt])
    const s = plan.scale
    const ox = plan.area.x - sheet.x0 * s
    const oy = plan.heightPt - plan.area.y + sheet.y0 * s
    const X = (x: number) => ox + x * s
    const Y = (y: number) => oy - y * s
    const seen = (b: [number, number, number, number]) => b[2] >= sheet.x0 - 4 && b[0] <= sheet.x1 + 4 && b[3] >= sheet.y0 - 4 && b[1] <= sheet.y1 + 4

    // Lines end at the sheet's own cut, not at the edge of the paper.
    const left = X(sheet.x0), right = X(sheet.x1), top = Y(sheet.y0), bottom = Y(sheet.y1)
    page.pushOperators(pushGraphicsState(), moveTo(left, bottom), lineTo(right, bottom), lineTo(right, top), lineTo(left, top), closePath(), clip(), endPath())
    for (const e of layout.edges) {
      if (seen(e.box)) page.drawSvgPath(e.path, { x: ox, y: oy, scale: s, borderColor: LINE, borderWidth: Math.max(0.35, 1.3 * s), borderLineCap: e.style === 'assumed' ? 1 : 0, ...(LINE_DASH[e.style] ? { borderDashArray: LINE_DASH[e.style]!.map((n) => n * s) } : {}) })
    }
    for (const u of layout.unions) {
      if (!seen(u.box)) continue
      const civil = u.union.kind === 'civil', end = unionEnd(u.union)
      page.drawSvgPath(u.path, { x: ox, y: oy, scale: s, borderColor: LINE, borderWidth: Math.max(0.4, 1.8 * s), ...(civil ? { borderDashArray: CIVIL_DASH.map((n) => n * s) } : {}) })
      page.drawCircle({ x: X(u.x), y: Y(u.y), size: 4 * s, color: civil ? rgb(1, 1, 1) : INK, ...(civil ? { borderColor: INK, borderWidth: 1.3 * s } : {}) })
      if (end === 'divorced' || end === 'separated') page.drawSvgPath(endMarks(...u.endAt, end === 'separated' ? 1 : 2), { x: ox, y: oy, scale: s, borderColor: INK, borderWidth: Math.max(0.4, 1.75 * s), borderLineCap: 1 })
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
        page.drawRectangle({ x: cx - width / 2 - 3, y: cy - 6, width: width + 6, height: 12, color: rgb(1, 1, 1) })
        page.drawText(label, { x: cx - width / 2, y: cy - 3, size, font: sans, color: hex(tie.color) })
      }
    }
    for (const c of layout.cards.values()) {
      if (c.x < sheet.x0 || c.x >= sheet.x1 || c.y < sheet.y0 - 1 || c.y >= sheet.y1) continue
      const p = byId.get(c.id)
      if (!p) continue
      const cy = Y(c.y + AVATAR_CY)
      page.drawCircle({ x: X(c.x), y: cy, size: (AVATAR + 3) * s, color: rgb(1, 1, 1), borderColor: RINGS[p.sex] ?? RINGS.U, borderWidth: 2.2 * s })
      const pic = pictures.get(c.id)
      if (pic) {
        // A round portrait: a polygon close enough to a circle at any size this prints.
        const r = AVATAR * s, steps = 48
        page.pushOperators(pushGraphicsState(), moveTo(X(c.x) + r, cy), ...Array.from({ length: steps }, (_, i) => lineTo(X(c.x) + r * Math.cos(((i + 1) / steps) * 2 * Math.PI), cy + r * Math.sin(((i + 1) / steps) * 2 * Math.PI))), closePath(), clip(), endPath())
        page.drawImage(pic, { x: X(c.x) - r, y: cy - r, width: 2 * r, height: 2 * r })
        page.pushOperators(popGraphicsState())
      }
      // A line going to a parent runs behind the name: paper under each line of text, as on the screen.
      let y = c.y + AVATAR_CY + AVATAR + 13
      const text: { line: string; y: number; size: number; font: PDFFont; color: Color }[] = []
      const add = (value: string, font: PDFFont, px: number, leading: number, color: Color) => {
        for (const line of wrapText(value, TEXT_MAX, (t) => font.widthOfTextAtSize(t, px))) {
          y += px * leading
          text.push({ line, y, size: px * s, font, color })
        }
      }
      add(printable(serif, p.hidden ? hiddenLabel : personName(p)), serif, NAME_PX, 1.2, INK)
      if (!p.hidden && dates) add(printable(sans, lifeYears(p)), sans, YEARS_PX, 1.3, SOFT)
      const around = marks?.byPerson.get(p.id)
      // Drawn after the sheet's cut is lifted: the pill reaches past the card, and stays whole on the card's sheet.
      if (around?.shown.length) pills.push(() => drawPill(page, around, X(c.x), cy, s, sans, uploads))
      for (const t of text) {
        const w = t.font.widthOfTextAtSize(t.line, t.size) + 3 * s
        page.drawRectangle({ x: X(c.x) - w / 2, y: Y(t.y) - t.size * 0.3, width: w, height: t.size * 1.3, color: rgb(1, 1, 1) })
      }
      for (const t of text) page.drawText(t.line, { x: X(c.x) - t.font.widthOfTextAtSize(t.line, t.size) / 2, y: Y(t.y), size: t.size, font: t.font, color: t.color })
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
  })
  onProgress?.(persons.length, persons.length)
  return pdf.save()
}
