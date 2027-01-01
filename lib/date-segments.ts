// What the compact date control (components/ui/date-input.tsx) does with its three boxes, kept apart from the screen so it can be tested:
// the order of the boxes in the person's format, turning what is typed into a stored date and back, stepping a box with the
// arrow keys, and checking that a range does not end before it starts. A date is stored exactly as before: "1887", "1887-04", "1887-04-09".
import { daysIn } from './date-valid'
import { parseStored, resolveFormat, type DateStyle } from './dates-format'

export type Part = 'y' | 'm' | 'd'
/** What is typed in each box: digits, or nothing. */
export type Draft = Record<Part, string>
export const EMPTY: Draft = { y: '', m: '', d: '' }
export const MIN_YEAR = 100

/** The boxes in the order and with the separator the person's date format has. ISO is year first; the American format month first; the rest day first. */
export function segmentOrder(style: DateStyle): { order: Part[]; sep: string } {
  const f = resolveFormat(style.format, style.lang)
  if (f === 'iso') return { order: ['y', 'm', 'd'], sep: '-' }
  if (f === 'mdy-slash') return { order: ['m', 'd', 'y'], sep: '/' }
  return { order: ['d', 'm', 'y'], sep: f === 'dmy-dot' ? '.' : '/' }
}

export const MAX_LENGTH: Record<Part, number> = { y: 4, m: 2, d: 2 }
const two = (n: number) => String(n).padStart(2, '0')

/** The boxes of a stored date; null for text that is not a plain date (a "~1930" or "spring 1900"), which the control shows as written. */
export function toDraft(value: string): Draft | null {
  const s = (value ?? '').trim()
  if (!s) return { ...EMPTY }
  const p = parseStored(s)
  if (!p || p.q) return null
  return { y: String(p.y), m: p.m ? two(p.m) : '', d: p.d ? two(p.d) : '' }
}

export type Checked = { ok: true; value: string } | { ok: false; reason: 'incomplete' | 'impossible' }

/** The stored date of what is typed. Nothing typed is the empty date; a year of three or four digits is a date; a month and a day need the year before them. */
export function fromDraft(d: Draft): Checked {
  if (!d.y && !d.m && !d.d) return { ok: true, value: '' }
  if (d.y.length < 3 || +d.y < MIN_YEAR) return { ok: false, reason: 'incomplete' }
  const y = +d.y
  if (!d.m) return d.d ? { ok: false, reason: 'impossible' } : { ok: true, value: String(y) }
  const m = +d.m
  if (m < 1 || m > 12) return { ok: false, reason: 'impossible' }
  if (!d.d) return { ok: true, value: `${String(y).padStart(4, '0')}-${two(m)}` }
  const day = +d.d
  if (day < 1 || day > daysIn(y, m)) return { ok: false, reason: 'impossible' }
  return { ok: true, value: `${String(y).padStart(4, '0')}-${two(m)}-${two(day)}` }
}

/** One box moved a step up or down (the arrow keys): the year within its limits, the month and the day round the end. From an empty box, up begins at `start` (a year), January or the 1st. */
export function step(d: Draft, part: Part, dir: 1 | -1, o: { start: number; max: number }): Draft {
  const out = { ...d }
  if (part === 'y') {
    const base = d.y ? +d.y : null
    out.y = String(Math.min(o.max, Math.max(MIN_YEAR, base === null ? o.start : base + dir)))
  } else if (part === 'm') {
    const n = d.m ? +d.m : 0
    out.m = two(n === 0 ? (dir === 1 ? 1 : 12) : ((n - 1 + dir + 12) % 12) + 1)
  } else {
    const top = d.m && +d.m >= 1 && +d.m <= 12 ? daysIn(d.y ? +d.y : 2000, +d.m) : 31
    const n = d.d ? +d.d : 0
    out.d = two(n === 0 ? (dir === 1 ? 1 : top) : ((n - 1 + dir + top) % top) + 1)
  }
  // A shorter month or a leap year leaves a day over: it falls back to the month's last.
  if (out.y && out.m && out.d && +out.m >= 1 && +out.m <= 12) { const top = daysIn(+out.y, +out.m); if (+out.d > top) out.d = two(top) }
  return out
}

/**
 * `end-before-start` when the end is before the start, else null. Each side is read as a stored date (an approximate "~"
 * date compares as its date; a start "before" a date or an end "after" one can contradict nothing). They are compared at the coarsest precision both have:
 * year against full date compares the years, year-month against full date the months. Equal is valid. A missing end means
 * still going, a missing start means unknown, and text that is not a date ("spring 1900") is not compared: all valid.
 */
export function rangeProblem(from: string, to: string): 'end-before-start' | null {
  const a = parseStored(from ?? ''), b = parseStored(to ?? '')
  if (!a || !b || a.q === '<' || b.q === '>') return null
  const pa = [a.y, a.m ?? 0, a.d ?? 0], pb = [b.y, b.m ?? 0, b.d ?? 0]
  for (let i = 0; i < 3; i++) {
    if (!pa[i] || !pb[i]) return null
    if (pb[i] !== pa[i]) return pb[i] < pa[i] ? 'end-before-start' : null
  }
  return null
}
