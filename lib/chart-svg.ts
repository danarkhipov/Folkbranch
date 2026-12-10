// The chart as one SVG page, made in the browser: the same page, margins, chart and key as the PDF, in vector. Text is
// turned into outlines (each distinct letter once, in <defs>), so the file opens the same where the two fonts are not
// installed, and portraits are embedded as small JPEGs. Loaded only when someone saves an SVG.
import fontkit from '@pdf-lib/fontkit'
import { AVATAR_CY } from './graph/layout'
import type { Layout } from './graph/layout'
import { FIRST, SECOND } from './brand'
import { AVATAR, COLORS, MARK_ICON, MARK_R, markPill, NAME_PX, PILL, pillOf, RINGS, squarePortrait, TEXT_MAX, TIE_STUB_TEXT, wrapText, YEARS_PX, type PrintMark, type PrintMarks, type PrintTie } from './chart-style'
import { CIVIL_DASH, endMarks, LINE_DASH } from './legend-symbols'
import { boxPath, KEY_BOX, type LaidOutLegend } from './legend-layout'
import type { PrintPlan } from './graph/print-plan'
import { META_PT, TITLE_PT } from './print-legend'
import { lifeYears, personName, unionEnd, type Person } from './types'

const DPI = 200, MAX_PX = 320
/** The part of fontkit's font this file uses (the package's own types stop at what pdf-lib needs). */
interface KitGlyph { id: number; path?: { commands?: unknown[]; toSVG(): string } }
interface KitFont { unitsPerEm: number; hasGlyphForCodePoint(cp: number): boolean; layout(text: string): { glyphs: KitGlyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] } }
interface Glyphs { font: KitFont; id: string; ems: number }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const n = (v: number) => (Math.round(v * 100) / 100).toString()
const fetchBytes = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return new Uint8Array(await r.arrayBuffer())
}
const portrait = async (p: Person, px: number, photo: boolean) => (await squarePortrait(p, px, photo)).toDataURL('image/jpeg', 0.8)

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
  photos?: boolean
  dates?: boolean
  onProgress?: (done: number, total: number) => void
}

export async function chartToSvg({ layout, persons, plan, title, hiddenLabel, marks, ties, legend, legendBox, block, photos = true, dates = true, onProgress }: SvgInput): Promise<string> {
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
  const px = Math.min(MAX_PX, Math.max(48, Math.ceil(((2 * AVATAR * s) / 72) * DPI)))
  const byId = new Map(persons.map((p) => [p.id, p]))
  const photosOut = new Map<string, string>()
  for (const [i, p] of persons.entries()) {
    if (!layout.cards.has(p.id)) continue
    try { photosOut.set(p.id, await portrait(p, px, photos)) } catch { /* a plain circle */ }
    if (i % 20 === 0) { onProgress?.(i, persons.length); await new Promise((r) => setTimeout(r)) }
  }

  const markSvg = (m: PrintMark, cx: number, cy: number, r: number) => {
    const size = (MARK_ICON / MARK_R) * r, k = size / 24
    const icon = m.picture
      ? `<image href="${m.picture.toDataURL('image/png')}" x="${n(cx - size / 2)}" y="${n(cy - size / 2)}" width="${n(size)}" height="${n(size)}"/>`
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
  for (const e of layout.edges) {
    const dash = LINE_DASH[e.style]
    chart += `<path d="${e.path}" fill="none" stroke="${COLORS.line}" stroke-width="${hair(1.3)}"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}${e.style === 'assumed' ? ' stroke-linecap="round"' : ''}/>`
  }
  for (const u of layout.unions) {
    const civil = u.union.kind === 'civil', end = unionEnd(u.union)
    chart += `<path d="${u.path}" fill="none" stroke="${COLORS.line}" stroke-width="${hair(1.8)}"${civil ? ` stroke-dasharray="${CIVIL_DASH.join(' ')}"` : ''}/>`
    chart += `<circle cx="${n(u.x)}" cy="${n(u.y)}" r="4" fill="${civil ? '#fff' : COLORS.ink}"${civil ? ` stroke="${COLORS.ink}" stroke-width="1.3"` : ''}/>`
    if (end === 'divorced' || end === 'separated') chart += `<path d="${endMarks(...u.endAt, end === 'separated' ? 1 : 2)}" fill="none" stroke="${COLORS.ink}" stroke-width="1.75" stroke-linecap="round"/>`
  }
  for (const tie of ties ?? []) {
    for (const { d, dash, width } of tie.strokes) chart += `<path d="${d}" fill="none" stroke="${tie.color}" stroke-width="${hair(width)}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''}/>`
    for (const d of tie.fills) chart += `<path d="${d}" fill="${tie.color}"/>`
    if (tie.stubLabel && tie.stubAt) {
      const size = 9 / s, max = Math.max(32 / s, TIE_STUB_TEXT)
      let label = tie.stubLabel
      if (widthOf(sans, size, label) > max) { const chars = [...label]; while (widthOf(sans, size, `${chars.join('')}…`) > max && chars.length) chars.pop(); label = `${chars.join('')}…` }
      const w = widthOf(sans, size, label)
      chart += `<rect x="${n(tie.stubAt.x - w / 2 - 3)}" y="${n(tie.stubAt.y - 6 / s)}" width="${n(w + 6)}" height="${n(12 / s)}" fill="#fff"/>${text(sans, size, label, tie.stubAt.x, tie.stubAt.y + 3 / s, tie.color, 'middle')}`
    }
  }
  let pills = ''
  for (const c of layout.cards.values()) {
    const p = byId.get(c.id)
    if (!p) continue
    const cy = c.y + AVATAR_CY, ring = RINGS[p.sex] ?? RINGS.U
    chart += `<circle cx="${n(c.x)}" cy="${n(cy)}" r="${AVATAR + 3}" fill="#fff" stroke="${ring}" stroke-width="2.2"/>`
    const pic = photosOut.get(c.id)
    if (pic) chart += `<clipPath id="c${esc(c.id)}"><circle cx="${n(c.x)}" cy="${n(cy)}" r="${AVATAR}"/></clipPath><image href="${pic}" x="${n(c.x - AVATAR)}" y="${n(cy - AVATAR)}" width="${2 * AVATAR}" height="${2 * AVATAR}" clip-path="url(#c${esc(c.id)})"/>`
    let y = cy + AVATAR + 13
    const lines: { line: string; y: number; f: Glyphs; px: number; fill: string }[] = []
    const add = (value: string, f: Glyphs, size: number, leading: number, fill: string) => {
      for (const line of wrapText(value, TEXT_MAX, (t) => widthOf(f, size, t))) { y += size * leading; lines.push({ line, y, f, px: size, fill }) }
    }
    add(p.hidden ? hiddenLabel : personName(p), serif, NAME_PX, 1.2, COLORS.ink)
    if (!p.hidden && dates) add(lifeYears(p), sans, YEARS_PX, 1.3, COLORS.soft)
    const around = marks?.byPerson.get(p.id)
    if (around?.shown.length) pills += pillSvg(around, c.x, cy)
    for (const l of lines) { const w = widthOf(l.f, l.px, l.line) + 3; chart += `<rect x="${n(c.x - w / 2)}" y="${n(l.y - l.px * 0.9)}" width="${n(w)}" height="${n(l.px * 1.3)}" fill="#fff"/>` }
    for (const l of lines) chart += text(l.f, l.px, l.line, c.x, l.y, l.fill, 'middle')
  }

  const A = plan.area, ox = A.x - sheet.x0 * s, oy = A.y - sheet.y0 * s
  let out = `<g clip-path="url(#area)"><g transform="translate(${n(ox)} ${n(oy)}) scale(${s.toFixed(5)})">${chart}</g></g>`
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
  onProgress?.(persons.length, persons.length)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(plan.widthPt)} ${n(plan.heightPt)}" width="${n(plan.widthPt)}pt" height="${n(plan.heightPt)}pt">\n<title>${esc(title)}</title>\n<defs>${[...defs].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join('')}<clipPath id="area"><rect x="${n(A.x)}" y="${n(A.y)}" width="${n(A.w)}" height="${n(A.h)}"/></clipPath></defs>\n<rect width="100%" height="100%" fill="#fff"/>\n${out}\n</svg>\n`
}
