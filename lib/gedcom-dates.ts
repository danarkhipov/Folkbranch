// Dates between what a card stores and what a GEDCOM file writes. A stored date (see lib/dates-format.ts) goes out as a
// GEDCOM date and comes back the same; anything else goes out as a date phrase and comes back as the person wrote it.
import { parseRange, parseStored, type DateParts } from './dates-format'
import { longText, val, type GedLine } from './gedcom-lines'
import { datesIn } from './search/dates'
import type { Lang } from './types'

/** No date is longer than this. A longer text is kept as written and never parsed, so no pattern here can run for long. */
export const MAX_DATE_CHARS = 200

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const MARKS: Record<string, string> = { ABT: '~', EST: '~', CAL: '~', BEF: '<', AFT: '>' }
const PREFIX: Record<DateParts['q'], string> = { '': '', '~': 'ABT ', '<': 'BEF ', '>': 'AFT ' }
const two = (n: string | number) => String(n).padStart(2, '0')

// A date the card has no form of its own for — another calendar, a year before our era, a year written both ways
// ("1731/32"), a date someone worked out (INT) — is kept in the file's own words and goes out again as a date.
/** GEDCOM 5.5.1 writes a calendar as "@#DJULIAN@"; 7.0, and the card, as a plain word. */
const CALENDARS: [string, string][] = [['JULIAN', '@#DJULIAN@'], ['HEBREW', '@#DHEBREW@'], ['FRENCH_R', '@#DFRENCH R@']]
const MONTH_WORDS = [...MONTHS, 'TSH', 'CSH', 'KSL', 'TVT', 'SHV', 'ADR', 'ADS', 'NSN', 'IYR', 'SVN', 'TMZ', 'AAV', 'ELL', 'VEND', 'BRUM', 'FRIM', 'NIVO', 'PLUV', 'VENT', 'GERM', 'FLOR', 'PRAI', 'MESS', 'THER', 'FRUC', 'COMP']
const WORD = new RegExp(`^(?:ABT|EST|CAL|BEF|AFT|BET|AND|FROM|TO|INT|JULIAN|HEBREW|FRENCH_R|BCE|B\\.C\\.|${MONTH_WORDS.join('|')}|\\d{1,4}|\\d{3,4}/\\d{2})$`, 'i')
const OWN_WORDS = /\b(?:JULIAN|HEBREW|FRENCH_R|BCE)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}])B\.C\.|(?<![\d/.-])\d{3,4}\/\d{2}(?![\d/.-])|^INT\s/iu

/** A GEDCOM date as it stands, with the calendar escapes written as words. */
const plainCalendar = (v: string) => CALENDARS.reduce((out, [word, escape]) => out.split(escape).join(word), v).replace(/@#DGREGORIAN@\s*/g, '')

/** Whether a stored text is one of those dates, word for word; a person's own sentence that mentions a calendar is not. */
function isOwnGedDate(s: string) {
  if (s.length > MAX_DATE_CHARS || !OWN_WORDS.test(s)) return false
  const date = /^INT\s/i.test(s) ? s.replace(/\s*\(.*\)$/, '') : s
  return date.split(' ').every((w) => WORD.test(w))
}

/** One date, no range and no period: "ABT 12 MAR 1890" → "~1890-03-12". What is not a date keeps its words. */
function oneDate(text: string): string {
  const marked = text.match(/^(ABT|EST|CAL|BEF|AFT)\s+(.+)$/i)
  const mark = marked ? MARKS[marked[1].toUpperCase()] : ''
  const rest = marked ? marked[2] : text
  const m = rest.match(/^(?:(\d{1,2})\s+)?(?:([A-Z]{3})\s+)?(\d{3,4})$/i)
  const month = m?.[2] ? MONTHS.indexOf(m[2].toUpperCase()) + 1 : 0
  if (!m || (!month && (m[1] || m[2]))) return mark + rest
  if (!month) return mark + m[3]
  return `${mark}${m[3].padStart(4, '0')}-${two(month)}${m[1] ? `-${two(m[1])}` : ''}`
}

/** A GEDCOM date as a card stores it: "12 MAR 1890" → "1890-03-12", "BET 1880 AND 1890" → "1880–1890", "(spring)" → "spring". */
export function fromGedDate(v: string): string {
  if (v.length > MAX_DATE_CHARS) return v.trim()
  const s = plainCalendar(v.trim())
  if (isOwnGedDate(s.replace(/\s+/g, ' '))) return s
  // A date phrase is GEDCOM's way of writing free text: the brackets are the file's, the words are the person's.
  const phrase = s.match(/^\(([\s\S]*)\)$/)
  if (phrase) return phrase[1].trim()
  // A period, as in a residence: FROM 1900 TO 1910.
  const period = s.match(/^FROM\s+(.+?)(?:\s+TO\s+(.+))?$/i)
  if (period) return period[2] ? `${oneDate(period[1])}–${oneDate(period[2])}` : `>${oneDate(period[1])}`
  const until = s.match(/^TO\s+(.+)$/i)
  if (until) return `<${oneDate(until[1])}`
  const range = s.match(/^BET\s+(.+?)\s+AND\s+(.+)$/i)
  if (range) return `${oneDate(range[1])}–${oneDate(range[2])}`
  return oneDate(s)
}

const gedParts = (p: DateParts) => PREFIX[p.q] + [p.d, p.m && MONTHS[p.m - 1], p.y].filter(Boolean).join(' ')

/** A stored date, or in a Spanish or Catalan archive one written out in words, alone in the field: "12 de marzo de 1890". */
function partsOf(text: string, lang: Lang): DateParts | null {
  const stored = parseStored(text)
  if (stored || (lang !== 'es' && lang !== 'ca')) return stored
  const q = (/^[~<>]/.test(text.trim()) ? text.trim()[0] : '') as DateParts['q']
  const words = text.trim().slice(q.length).trim()
  const [d, ...more] = datesIn(words)
  return d && !more.length && d.month && d.start === 0 && d.end === words.length ? { q, y: d.year, m: d.month, d: d.day } : null
}

function rangeOf(text: string, lang: Lang): [DateParts, DateParts] | null {
  const stored = parseRange(text)
  if (stored) return stored
  const ends = text.match(/^([^–]+)–([^–]+)$/)
  const a = ends && partsOf(ends[1], lang), b = ends && partsOf(ends[2], lang)
  return a && b ? [a, b] : null
}

/** `period`: the date says how long something lasted (a residence, a job), not when an event happened. */
export function toGedDate(v: string, lang: Lang = 'ru', period = false, version: '5.5.1' | '7.0' = '5.5.1'): string {
  // One line, always: a date with a line break in it would start a record of its own in the file.
  const s = v.replace(/\s+/g, ' ').trim()
  if (!s) return ''
  if (s.length <= MAX_DATE_CHARS) {
    if (isOwnGedDate(s)) return version === '7.0' ? s.replace(/B\.C\./gi, 'BCE') : CALENDARS.reduce((out, [word, escape]) => out.replace(new RegExp(`\\b${word}\\b`, 'gi'), escape), s.replace(/\bBCE\b/gi, 'B.C.'))
    const one = partsOf(s, lang)
    if (one) return period && one.q === '>' ? `FROM ${gedParts({ ...one, q: '' })}` : period && one.q === '<' ? `TO ${gedParts({ ...one, q: '' })}` : gedParts(one)
    // GEDCOM allows no "about" inside BET … AND or FROM … TO: such a range goes out in its own words.
    const range = rangeOf(s, lang)
    if (range && !range[0].q && !range[1].q) return period ? `FROM ${gedParts(range[0])} TO ${gedParts(range[1])}` : `BET ${gedParts(range[0])} AND ${gedParts(range[1])}`
  }
  // A phrase. Always one pair of brackets around the stored words, and reading takes exactly one pair off.
  return `(${s})`
}

/** The DATE line of an event. GEDCOM 7.0 has no free text inside a date: the words go under it as PHRASE. */
export function gedDateLines(level: number, stored: string, lang: Lang, version: '5.5.1' | '7.0', period = false): string[] {
  const value = toGedDate(stored, lang, period, version)
  if (!value) return []
  return version === '7.0' && value.startsWith('(') ? [`${level} DATE`, `${level + 1} PHRASE ${value.slice(1, -1)}`] : [`${level} DATE ${value}`]
}

/** The stored date of an event: its DATE, or the PHRASE under an empty one (GEDCOM 7.0). */
export function readGedDate(event: GedLine | undefined): string {
  const date = event?.children.find((c) => c.tag === 'DATE')
  if (!date) return ''
  const value = longText(date)
  return value ? fromGedDate(value) : val(date, 'PHRASE')
}

/** "FROM 1910 TO 1950" as two stored dates, for a genogram marker or a relationship line. */
export function readGedPeriod(value: string): { from: string; to: string } {
  const m = value.length <= MAX_DATE_CHARS * 2 ? value.match(/^(?:FROM\s+(.+?))?\s*(?:TO\s+(.+))?$/i) : null
  return { from: m?.[1] ? fromGedDate(m[1]) : '', to: m?.[2] ? fromGedDate(m[2]) : '' }
}
