// What the printed chart and its picture share, so the two never drift apart: colours, sizes, how a name wraps,
// and a person's portrait as a square.
import { lifeYearsShort, pageDateStyle, personName, type Person } from './types'
import { langDef } from './languages'
import type { TiePos, TieStroke } from './graph/ties'
import { AVATAR_CY, CAPTION_W, PRINT_PITCH } from './graph/metrics'
import { MARKS_ON_CARD } from './genogram'

export const COLORS = { ink: '#2a2620', soft: '#5c564a', line: '#736b5c', paper: '#fbf8f1', accent: '#a4502e', avatarBack: '#e7dfcd' }
export const RINGS: Record<string, string> = { M: '#5c7a82', F: '#b4694f', U: '#8a8272' }
export const AVATAR = 30, NAME_PX = 15, YEARS_PX = 12

/** Lines of at most `max` wide; a word wider than that is cut with a hyphen. `width` measures in the caller's font. */
export function wrapText(text: string, max: number, width: (s: string) => number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && width(next) > max) { lines.push(line); line = word } else line = next
    while (width(line) > max) {
      let n = line.length - 1
      while (n > 1 && width(`${line.slice(0, n)}-`) > max) n--
      lines.push(`${line.slice(0, n)}-`)
      line = line.slice(n)
    }
  }
  if (line) lines.push(line)
  return lines
}

/** The two lines under a portrait, written on the page before drawing starts: a worker knows neither the reader's language nor their date format. */
export interface CardText { name: string; years: string }
/**
 * A living person's open range ends in the word of the language the page is read in ("now", "н. в."), the same language as
 * the dates' format and every other word on the file: not the archive's, which would put a Russian "н. в." into a German page.
 */
export function cardText(p: Person, hiddenLabel: string, dates: boolean): CardText {
  if (p.hidden) return { name: hiddenLabel, years: '' }
  const name = personName(p)
  if (!dates) return { name, years: '' }
  const open = langDef(pageDateStyle().lang).openEnd
  return { name, years: lifeYearsShort(p, '?', open) }
}

export const captionPaper = (paper: string) => paper
export const DATE_INK = '#5f584b'

/** One opaque rounded plate, measured in chart units from its top. Compact printed columns
 * keep eight units between neighbours. Measure with each renderer's actual fonts. */
export function caption<F>(said: CardText, compact: boolean | undefined, serif: F, sans: F, measure: (font: F, size: number, text: string) => number) {
  const max = (compact ? PRINT_PITCH - 8 : CAPTION_W) - 16
  const nameSize = /[^\s-]{12}/.test(said.name) ? 13.5 : NAME_PX
  const lines: { text: string; font: F; size: number; y: number; width: number; color: string }[] = []
  let y = 5
  function add(text: string, font: F, size: number, color: string) {
    lines.push({ text, font, size, color, y: y + size * 0.95, width: measure(font, size, text) })
    y += size * 1.2
  }
  for (const line of wrapText(said.name, Math.min(max, nameSize === NAME_PX ? 148 : 156), (t) => measure(serif, nameSize, t))) add(line, serif, nameSize, COLORS.ink)
  if (said.years) {
    y += 3
    const width = (t: string) => measure(sans, YEARS_PX, t)
    let date = said.years
    if (width(date) > max) {
      while (date && width(date + '…') > max) date = date.slice(0, -1)
      date += '…'
    }
    add(date, sans, YEARS_PX, DATE_INK)
  }
  return { lines, w: Math.max(0, ...lines.map((l) => l.width)) + 16, h: y + 6 }
}

/** A portrait on paper: the pixels 200 dpi needs at the chart's scale, and no more than would only make the file heavy. */
export const paperPortraitPx = (scale: number) => Math.min(320, Math.max(48, Math.ceil(((2 * AVATAR * scale) / 72) * 200)))

/**
 * A genogram marker as print draws it: the icon's path data in a 24-unit box, and its colours. A marker with an uploaded
 * icon carries it as `image`, and one with a Lucide icon outside the catalogue its name as `icon`: lib/print-marks.ts
 * turns them into `picture` and real `paths` before anything is drawn; until then, and if that fails, `paths` is a tag.
 */
export interface PrintMark { paths: string[]; fg: string; bg: string; border: string; image?: string; icon?: string; picture?: MarkPicture }
/** An uploaded icon as each renderer takes it: the canvas it was drawn on, or in a worker a bitmap or a PNG address. */
export type MarkPicture = HTMLCanvasElement | ImageBitmap | string
/** The icon's PNG address, for the vector formats. */
export const pictureUrl = (picture: MarkPicture) => (typeof picture === 'string' ? picture : (picture as HTMLCanvasElement).toDataURL('image/png'))
/** The markers around each portrait (up to three, then a count), and the legend listing them. */
export interface PrintMarks {
  byPerson: Map<string, { shown: PrintMark[]; more: number }>
  legend: { title: string; groups: { name: string; color: string; items: { mark: PrintMark; label: string; cards: number }[] }[] } | null
}
/** Radius of a marker's disc in the legend, and its icon's side. */
export const MARK_R = 11, MARK_ICON = 13

/**
 * A card's markers as one pill at the portrait's right shoulder, as on the screen (globals.css .pcard .geno-mark): up to
 * three discs overlapping and, when there are more, how many there are. In chart units, y down, from the portrait's
 * centre: its left edge 19 to the right, its top 12 above the card's.
 */
export const PILL = { left: 19, top: -(AVATAR_CY + 12), h: 24, pad: 2, dot: 10, step: 14, gap: 4, end: 7, countPx: 11, paper: '#fffdf8', border: '#948b7a' }

/** Where the pill and each of its parts go for `discs` markers and, when `countWidth` is given, a count that wide. */
export function markPill(discs: number, countWidth: number | null = null) {
  const cy = PILL.top + PILL.h / 2
  const at = Array.from({ length: discs }, (_, i) => ({ cx: PILL.left + PILL.pad + PILL.dot + i * PILL.step, cy }))
  const last = PILL.left + PILL.pad + 2 * PILL.dot + Math.max(0, discs - 1) * PILL.step
  const count = countWidth === null ? null : { x: last + PILL.gap, cy, w: countWidth }
  const right = count ? count.x + count.w + PILL.end : last + PILL.pad
  return { x: PILL.left, y: PILL.top, w: right - PILL.left, h: PILL.h, r: PILL.h / 2, discs: at, count }
}

/** What a card's pill holds: the first three markers, and the count of all of them when there are more. */
export function pillOf(around: { shown: PrintMark[]; more: number }) {
  const total = around.shown.length + around.more
  const shown = around.shown.slice(0, MARKS_ON_CARD)
  return { shown, count: total > shown.length ? String(total) : null }
}

export interface PrintTie {
  strokes: TieStroke[]
  fills: string[]
  color: string
  box?: TiePos['box']
  stubLabel?: string
  stubAt?: { x: number; y: number }
}
export interface PrintTieLegend { title: string; items: { ink: PrintTie; label: string; count: number }[] }
export const TIE_STUB_TEXT = 152
