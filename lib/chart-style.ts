// What the printed chart and its picture share, so the two never drift apart: colours, sizes, how a name wraps,
// and a person's portrait as a square.
import { avatarUrl } from './client'
import { drawnAvatar } from './avatar'
import type { Person } from './types'
import type { TiePos, TieStroke } from './graph/ties'
import { AVATAR_CY } from './graph/metrics'
import { MARKS_ON_CARD } from './genogram'

export const COLORS = { ink: '#2a2620', soft: '#5c564a', line: '#736b5c', paper: '#fbf8f1', accent: '#a4502e', avatarBack: '#e7dfcd' }
export const RINGS: Record<string, string> = { M: '#5c7a82', F: '#b4694f', U: '#8a8272' }
export const AVATAR = 30, NAME_PX = 15, YEARS_PX = 13, TEXT_MAX = 120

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

/** A person's portrait cut to a square of `px`. A drawn avatar is a square SVG whose reported size is not its own: drawn whole. */
export async function squarePortrait(p: Person, px: number, photo = true) {
  const img = new Image()
  img.src = photo ? avatarUrl(p) : drawnAvatar(p)
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = px
  const x = c.getContext('2d')!
  x.fillStyle = COLORS.avatarBack
  x.fillRect(0, 0, px, px)
  if (img.src.startsWith('data:image/svg') || !img.naturalWidth || !img.naturalHeight) x.drawImage(img, 0, 0, px, px)
  else {
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    x.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, px, px)
  }
  return c
}

/**
 * A genogram marker as print draws it: the icon's path data in a 24-unit box, and its colours. A marker with an uploaded
 * icon carries it as `image`, and one with a Lucide icon outside the catalogue its name as `icon`: lib/print-marks.ts
 * turns them into `picture` and real `paths` before anything is drawn; until then, and if that fails, `paths` is a tag.
 */
export interface PrintMark { paths: string[]; fg: string; bg: string; border: string; image?: string; icon?: string; picture?: HTMLCanvasElement }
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
