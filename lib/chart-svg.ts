// The chart as one SVG page, made in the browser: the same page, margins, chart and key as the PDF, in vector. Text is
// turned into outlines (each distinct letter once, in <defs>), so the file opens the same where the two fonts are not
// installed, and portraits are embedded as small JPEGs. Loaded only when someone saves an SVG.
import fontkit from '@pdf-lib/fontkit'
import { AVATAR_CY } from './graph/layout'
import type { Layout } from './graph/layout'
import { FIRST, SECOND } from './brand'
import { AVATAR, COLORS, MARK_ICON, MARK_R, cardText, markPill, caption, captionPaper, paperPortraitPx, PILL, pictureUrl, pillOf, RINGS, TIE_STUB_TEXT, type CardText, type PrintMark, type PrintMarks, type PrintTie } from './chart-style'
import { CIVIL_DASH, endMarks, LINE_DASH } from './legend-symbols'
import { avatarHalf, avatarInk, avatarOutline, avatarSvg } from './chart-avatar'
import { GRID_W, sheetMarks, tileBlob, type SheetStyle } from './chart-sheet'
import { paperStrokes, scaleDash, yearAxis } from './graph/edge-paths'
import { boxPath, KEY_BOX, type LaidOutLegend } from './legend-layout'
import type { PrintPlan } from './graph/print-plan'
import { META_PT, TITLE_PT } from './print-legend'
import { unionEnd, type Person } from './types'
import { escapeHtml as esc } from './util/html'

/** The part of fontkit's font this file uses (the package's own types stop at what pdf-lib needs). */
interface KitGlyph { id: number; path?: { commands?: unknown[]; toSVG(): string } }
interface KitFont { unitsPerEm: number; hasGlyphForCodePoint(cp: number): boolean; layout(text: string): { glyphs: KitGlyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] } }
interface Glyphs { font: KitFont; id: string; ems: number }

const n = (v: number) => (Math.round(v * 100) / 100).toString()
const fetchBytes = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}

const base64 = (bytes: Uint8Array) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s) }

export interface SvgInput {
  layout: Layout
  persons: Person[]
  plan: PrintPlan
  title: string
  hiddenLabel: string
  marks?: PrintMarks
  ties?: PrintTie[]
  legend?: LaidOutLegend | null
  legendBox?: { x: number; y: number; w: number; h: number } | null
  /** The title block at the top of the page, when it is on. */
  block?: { name: string; meta: string; scale: number } | null
  dates?: boolean
  /** The archive's own paper behind the chart, when it is wanted on the page. */
  sheet?: SheetStyle
  /** Cards drawn out of all. */
  onProgress?: (done: number, total: number) => void
  /** Awaited between cards, so the page stays alive while it draws (lib/export/pace.ts). */
  pace?: () => Promise<void>
  /** A person's portrait at `px` as a data address; without one the card keeps its plain circle. */
  portrait?: (p: Person, px: number) => string | undefined | Promise<string | undefined>
  texts?: ReadonlyMap<string, CardText>
}

export async function chartToSvg({ layout, persons, plan, title, hiddenLabel, marks, ties, legend, legendBox, block, dates = true, sheet: ground, onProgress, pace, portrait, texts }: SvgInput): Promise<string> {
  const [serifBytes, sansBytes] = await Promise.all([fetchBytes('/fonts/Literata-SemiBold.ttf'), fetchBytes('/fonts/GolosText-Regular.ttf')])
  const make = (bytes: Uint8Array, id: string): Glyphs => { const font = (fontkit as unknown as { create(b: Uint8Array): KitFont }).create(bytes); return { font, id, ems: font.unitsPerEm } }
  const serif = make(serifBytes, 's'), sans = make(sansBytes, 'g')
  const defs = new Map<string, string>()
  const glyphRun = (f: Glyphs, text: string) => {
    const known = [...text].filter((ch) => f.font.hasGlyphForCodePoint(ch.codePointAt(0)!)).join('')
    return f.font.layout(known)
  }
  const widthOf = (f: Glyphs, size: number, text: string) => glyphRun(f, text).positions.reduce((a, p) => a + p.xAdvance, 0) * size / f.ems
  /** A text as outlines: one <use> per letter, the letter's outline kept once in <defs>. */
  const text = (f: Glyphs, size: number, value: string, x: number, y: number, fill: string, anchor: 'start' | 'middle' | 'end' = 'start') => {
    const run = glyphRun(f, value), k = size / f.ems
    const total = run.positions.reduce((a, p) => a + p.xAdvance, 0) * k
    let pen = anchor === 'middle' ? x - total / 2 : anchor === 'end' ? x - total : x
    let out = ''
    run.glyphs.forEach((g, i) => {
      const pos = run.positions[i], id = `${f.id}${g.id}`
      if (g.path && g.path.commands?.length) {
        if (!defs.has(id)) defs.set(id, g.path.toSVG())
        out += `<use href="#${id}" transform="translate(${n(pen + pos.xOffset * k)} ${n(y - pos.yOffset * k)}) scale(${k.toFixed(5)} ${(-k).toFixed(5)})"/>`
      }
      pen += pos.xAdvance * k
    })
    return out ? `<g fill="${fill}">${out}</g>` : ''
  }

  const s = plan.scale, sheet = plan.sheets[0]
  const px = paperPortraitPx(s)
  const byId = new Map(persons.map((p) => [p.id, p]))
  const photosOut = new Map<string, string>()
  for (const p of persons) {
    if (!layout.cards.has(p.id)) continue
    try { const jpeg = await portrait?.(p, px); if (jpeg) photosOut.set(p.id, jpeg) } catch { /* a plain circle */ }
    await pace?.()
  }

  const markSvg = (m: PrintMark, cx: number, cy: number, r: number) => {
    const size = (MARK_ICON / MARK_R) * r, k = size / 24
    const icon = m.picture
      ? `<image href="${pictureUrl(m.picture)}" x="${n(cx - size / 2)}" y="${n(cy - size / 2)}" width="${n(size)}" height="${n(size)}"/>`
      : `<g transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${k.toFixed(4)})" fill="none" stroke="${m.fg}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${m.paths.map((d) => `<path d="${d}"/>`).join('')}</g>`
    return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${m.bg}" stroke="${m.border}" stroke-width="${n(r / 9)}"/>${icon}`
  }
  const pillSvg = (around: { shown: PrintMark[]; more: number }, cx: number, cy: number) => {
    const { shown, count } = pillOf(around)
    const pill = markPill(shown.length, count ? widthOf(sans, PILL.countPx, count) : null)
    const left = cx + pill.x + 0.5, top = cy + pill.y + 0.5, right = cx + pill.x + pill.w - 0.5, bottom = cy + pill.y + pill.h - 0.5, k = pill.r - 0.5
    let out = `<path d="M${n(left + k)} ${n(top)}H${n(right - k)}A${n(k)} ${n(k)} 0 0 1 ${n(right - k)} ${n(bottom)}H${n(left + k)}A${n(k)} ${n(k)} 0 0 1 ${n(left + k)} ${n(top)}Z" fill="${PILL.paper}" stroke="${PILL.border}"/>`
    shown.forEach((m, i) => { const d = pill.discs[i]; out += `<circle cx="${n(cx + d.cx)}" cy="${n(cy + d.cy)}" r="${PILL.dot + 1.5}" fill="${PILL.paper}"/>${markSvg(m, cx + d.cx, cy + d.cy, PILL.dot)}` })
    if (count && pill.count) out += text(sans, PILL.countPx, count, cx + pill.count.x, cy + pill.count.cy + PILL.countPx * 0.36, COLORS.soft)
    return out
  }

  // The chart, in chart units under one transform; stroke widths keep a hair of a point at any scale.
  const hair = (w: number) => n(Math.max(w, 0.35 / s))
  let chart = ''
  for (const m of yearAxis(layout, COLORS.soft)) {
    if (m.k === 'line') chart += `<path d="M${n(m.x)} ${n(m.y1)}V${n(m.y2)}" fill="none" stroke="${m.color}" stroke-width="${hair(1)}" stroke-dasharray="${m.dash.join(' ')}"/>`
    else if (m.k === 'dot') chart += `<circle cx="${n(m.x)}" cy="${n(m.y)}" r="${n(m.r)}" fill="${m.color}"/>`
    else chart += text(sans, m.px, m.text, m.x, m.y, m.color, 'middle')
  }
  const ink = paperStrokes(layout.style), frame = layout.style.avatar
  const lineInk = ink.lineColor ?? COLORS.line, unionInk = ink.unionColor ?? COLORS.line, dotInk = ink.dotColor ?? COLORS.ink, paper = ground?.paper ?? '#fff'
  for (const e of layout.edges) {
    const dash = scaleDash(LINE_DASH[e.style], layout.style)
    chart += `<path d="${e.path}" fill="none" stroke="${lineInk}" stroke-width="${hair(ink.line)}"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}${e.style === 'assumed' ? ' stroke-linecap="round"' : ''}/>`
  }
  for (const u of layout.unions) {
    const civil = u.union.kind === 'civil', end = unionEnd(u.union)
    chart += `<path d="${u.path}" fill="none" stroke="${unionInk}" stroke-width="${hair(ink.union)}"${civil ? ` stroke-dasharray="${scaleDash(CIVIL_DASH, layout.style)!.join(' ')}"` : ''}/>`
    if (u.hasChildren && ink.dotR) chart += `<circle cx="${n(u.x)}" cy="${n(u.y)}" r="${n(ink.dotR)}" fill="${civil ? paper : dotInk}"${civil ? ` stroke="${dotInk}" stroke-width="${n(ink.dotRing)}"` : ''}/>`
    if (end === 'divorced' || end === 'separated') chart += `<path d="${endMarks(...u.endAt, end === 'separated' ? 1 : 2, ink.endScale)}" fill="none" stroke="${COLORS.ink}" stroke-width="${n(ink.endWidth)}" stroke-linecap="round"/>`
  }
  for (const tie of ties ?? []) {
    for (const { d, dash, width } of tie.strokes) chart += `<path d="${d}" fill="none" stroke="${tie.color}" stroke-width="${hair(width)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`
    for (const d of tie.fills) chart += `<path d="${d}" fill="${tie.color}"/>`
    if (tie.stubLabel && tie.stubAt) {
      const size = 9 / s, max = Math.max(32 / s, TIE_STUB_TEXT)
      let label = tie.stubLabel
      if (widthOf(sans, size, label) > max) { const chars = [...label]; while (widthOf(sans, size, `${chars.join('')}…`) > max && chars.length) chars.pop(); label = `${chars.join('')}…` }
      const w = widthOf(sans, size, label)
      chart += `<rect x="${n(tie.stubAt.x - w / 2 - 3)}" y="${n(tie.stubAt.y - 6 / s)}" width="${n(w + 6)}" height="${n(12 / s)}" fill="${paper}"/>${text(sans, size, label, tie.stubAt.x, tie.stubAt.y + 3 / s, tie.color, 'middle')}`
    }
  }
  let pills = ''
  let drawnCards = 0
  for (const c of layout.cards.values()) {
    onProgress?.(++drawnCards, layout.cards.size)
    await pace?.()
    const p = byId.get(c.id)
    if (!p) continue
    const cy = c.y + AVATAR_CY, ring = RINGS[p.sex] ?? RINGS.U
    const pic = photosOut.get(c.id)
    if (frame) {
      const { under, over } = avatarInk(frame, frame.color ?? ring), r = avatarHalf(frame), d = avatarOutline(frame)
      chart += `<g transform="translate(${n(c.x)} ${n(cy)})">${avatarSvg([...under, { d, fill: COLORS.avatarBack }])}${pic ? `<clipPath id="c${esc(c.id)}"><path d="${d}"/></clipPath><image href="${pic}" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" clip-path="url(#c${esc(c.id)})"/>` : ''}${avatarSvg(over)}</g>`
    } else chart += `<circle cx="${n(c.x)}" cy="${n(cy)}" r="${AVATAR + 3}" fill="#fff" stroke="${ring}" stroke-width="2.2"/>`
    if (pic && !frame) chart += `<clipPath id="c${esc(c.id)}"><circle cx="${n(c.x)}" cy="${n(cy)}" r="${AVATAR}"/></clipPath><image href="${pic}" x="${n(c.x - AVATAR)}" y="${n(cy - AVATAR)}" width="${2 * AVATAR}" height="${2 * AVATAR}" clip-path="url(#c${esc(c.id)})"/>`
    const said = texts?.get(p.id) ?? cardText(p, hiddenLabel, dates)
    const { lines, w, h } = caption(said, layout.compact, serif, sans, widthOf)
    const top = cy + AVATAR + 10
    chart += `<rect x="${n(c.x - w / 2)}" y="${n(top)}" width="${n(w)}" height="${n(h)}" rx="8" fill="${captionPaper(ground?.paper ?? '#ffffff')}"/>`
    const around = marks?.byPerson.get(p.id)
    if (around?.shown.length) pills += pillSvg(around, c.x, cy)
    for (const l of lines) chart += text(l.font, l.size, l.text, c.x, top + l.y, l.color, 'middle')
  }

  const A = plan.area, ox = A.x - sheet.x0 * s, oy = A.y - sheet.y0 * s
  const sheetPath = ground ? sheetMarks(ground, 0, 0, plan.widthPt / s, plan.heightPt / s) : ''
  // The grain is one small picture inside the file, repeated by a pattern.
  const blob = ground && await tileBlob(ground), side = ground?.tile?.side ?? 0
  const grain = blob ? `<pattern id="grain" width="${side}" height="${side}" patternUnits="userSpaceOnUse"><image width="${side}" height="${side}" href="data:${blob.type || 'image/webp'};base64,${base64(new Uint8Array(await blob.arrayBuffer()))}"/></pattern><rect transform="scale(${s.toFixed(5)})" width="${n(plan.widthPt / s)}" height="${n(plan.heightPt / s)}" fill="url(#grain)"/>` : ''
  const under = ground ? `<rect width="${n(plan.widthPt)}" height="${n(plan.heightPt)}" fill="${ground.paper}"/>${grain}${sheetPath ? `<path transform="scale(${s.toFixed(5)})" d="${sheetPath}" ${ground.pattern === 'dots' ? `fill="${ground.ink}"` : `fill="none" stroke="${ground.ink}" stroke-width="${GRID_W}"`}/>` : ''}` : ''
  let out = `${under}<g clip-path="url(#area)"><g transform="translate(${n(ox)} ${n(oy)}) scale(${s.toFixed(5)})">${chart}</g></g>`
  out += `<g transform="translate(${n(ox)} ${n(oy)}) scale(${s.toFixed(5)})">${pills}</g>`
  // The key and the title block, in points.
  if (legend && legendBox) {
    let k = ''
    for (const op of legend.ops) {
      if (op.k === 'box') k += `<path d="${boxPath(op.x, op.y, op.w, op.h, op.r)}" fill="${KEY_BOX.fill}" stroke="${KEY_BOX.stroke}" stroke-width="${n(op.r / 8)}"/>`
      else if (op.k === 'text') k += text(op.face === 'serif' ? serif : sans, op.size, op.text, op.x, op.y, op.color === 'soft' || op.color === 'faint' ? COLORS.soft : op.color === 'accent' ? COLORS.accent : COLORS.ink)
      else if (op.k === 'dot') k += `<circle cx="${n(op.x)}" cy="${n(op.y)}" r="${n(op.r)}" fill="${op.color}"/>`
      else if (op.k === 'marker') k += markSvg(op.mark, op.x, op.y, op.r)
      else k += `<g transform="translate(${n(op.x)} ${n(op.y)}) scale(${op.scale.toFixed(4)}) translate(${-op.origin[0]} ${-op.origin[1]})" stroke-linecap="round" stroke-linejoin="round">${op.shapes.map((sh) => `<path d="${sh.d}" fill="${sh.fill ?? 'none'}"${sh.stroke ? ` stroke="${sh.stroke}" stroke-width="${sh.width ?? 1}"` : ''}${sh.dash ? ` stroke-dasharray="${sh.dash.join(' ')}"` : ''}/>`).join('')}</g>`
    }
    out += `<g transform="translate(${n(legendBox.x)} ${n(legendBox.y)})">${k}</g>`
  }
  if (block) out += text(serif, TITLE_PT * block.scale, block.name, plan.marginPt, plan.marginPt + TITLE_PT * block.scale, COLORS.ink) + text(sans, META_PT * block.scale, block.meta, plan.marginPt, plan.marginPt + TITLE_PT * block.scale * 1.25 + META_PT * block.scale * 1.2, COLORS.soft)
  // The app's mark and the family's name at the foot, as the PDF has them.
  const mark = 16, at = plan.marginPt / 3
  out += `<g transform="translate(${n(plan.marginPt)} ${n(plan.heightPt - at - mark * 0.8)}) scale(${(mark / 64).toFixed(4)})"><path d="${FIRST}" fill="${COLORS.ink}"/><path d="${SECOND}" fill="${COLORS.accent}"/></g>${text(serif, 12, title, plan.marginPt + mark + 5, plan.heightPt - at, COLORS.ink)}`
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(plan.widthPt)} ${n(plan.heightPt)}" width="${n(plan.widthPt)}pt" height="${n(plan.heightPt)}pt">\n<title>${esc(title)}</title>\n<defs>${[...defs].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('')}<clipPath id="area"><rect x="${n(A.x)}" y="${n(A.y)}" width="${n(A.w)}" height="${n(A.h)}"/></clipPath></defs>\n<rect width="100%" height="100%" fill="#fff"/>\n${out}\n</svg>\n`
}
