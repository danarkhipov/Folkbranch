// How a stored date is shown to people, and how a date a person typed becomes a stored one. This is the only place that
// does either: the screen, the print, the images, the history and the assistant's texts all go through it.
//
// What is stored never changes with the display: `1970-08-08`, `1970-08`, `1970`, `~1930`, `<1900`, `>1900`, a range
// `1941–1944`, and the older day-first `08.08.1970` and `08.1970` that file imports write. Only a value that is one of
// these is reformatted; anything else ("1883 or 1886", "spring 1900") is shown exactly as it was written.
// Nothing here reads the machine's time zone or locale: a date is three numbers, and the month names come from `Intl`
// with `timeZone: 'UTC'`.
import { LANGUAGES, type Lang } from './languages'
import { realDay } from './date-valid'
import { writtenDate } from './date-words'
import { datesIn } from './search/dates'

/** What a person (or the archive) chooses. `auto` follows the language. */
export const DATE_FORMATS = ['auto', 'dmy-dot', 'dmy-slash', 'mdy-slash', 'iso', 'long'] as const
export type DateFormat = (typeof DATE_FORMATS)[number]
/** What a date is really written in: `short` is the month in letters, short ("8 Aug 1970"), which English uses when nothing is chosen. */
export type ShownFormat = Exclude<DateFormat, 'auto'> | 'short'

export const isDateFormat = (v: unknown): v is DateFormat => typeof v === 'string' && (DATE_FORMATS as readonly string[]).includes(v)

/** The format each language uses when none is chosen: the numeric order and separator its readers know. English has two orders (8/8 is not enough), so its month is in letters. */
export const AUTO_FORMAT: Record<Lang, ShownFormat> = {
  ru: 'dmy-dot', uk: 'dmy-dot', pl: 'dmy-dot', de: 'dmy-dot',
  es: 'dmy-slash', ca: 'dmy-slash', 'pt-BR': 'dmy-slash', it: 'dmy-slash', fr: 'dmy-slash',
  en: 'short', xx: 'short',
}

/** How dates are read on this page or in this text: the person's choice and the language the words are in. */
export interface DateStyle { format: DateFormat; lang: Lang }

export const resolveFormat = (format: DateFormat | undefined, lang: Lang): ShownFormat =>
  !format || format === 'auto' ? (AUTO_FORMAT[lang] ?? 'short') : format

/** The sample every choice is shown with: a day above 12, so no order can be mistaken for another. */
export const SAMPLE = '1970-08-23'

/** What a range's dash is written with. */
export const DASH = ' – '

// ── Reading what is stored ────────────────────────────────────────────────────────────────────────────

export interface DateParts { q: '' | '~' | '<' | '>'; y: number; m?: number; d?: number }

const MIN_YEAR = 100
const valid = (y: number, m?: number, d?: number) => y >= MIN_YEAR && y <= 9999 && (m === undefined || (d === undefined ? m >= 1 && m <= 12 : realDay(y, m, d)))

/** One date as stored, with its qualifier; null for anything that is not one (a day no calendar has, free text). */
export function parseStored(text: string): DateParts | null {
  const s = (text ?? '').trim()
  const q = (/^[~<>]/.test(s) ? s[0] : '') as DateParts['q']
  const body = (q ? s.slice(1) : s).trim()
  let m = /^(\d{3,4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(body)
  if (m) return build(q, +m[1], m[2] ? +m[2] : undefined, m[3] ? +m[3] : undefined)
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(body)
  if (m) return build(q, +m[3], +m[2], +m[1])
  m = /^(\d{1,2})\.(\d{4})$/.exec(body)
  if (m) return build(q, +m[2], +m[1])
  return null
}
const build = (q: DateParts['q'], y: number, m?: number, d?: number): DateParts | null => (valid(y, m, d) ? { q, y, ...(m ? { m } : {}), ...(d ? { d } : {}) } : null)

/** The two ends of a stored range, or null when the text is not a range of two dates. */
export function parseRange(text: string): [DateParts, DateParts] | null {
  const s = (text ?? '').trim()
  const parts = /^(\d{3,4})-(\d{3,4})$/.exec(s)?.slice(1) ?? /^(.+?)\s*[–—]\s*(.+)$/.exec(s)?.slice(1) ?? /^(.+?)\s+-\s+(.+)$/.exec(s)?.slice(1)
    ?? /^([~<>]?\d{3,4}(?:-\d{2}(?:-\d{2})?)?)\/([~<>]?\d{3,4}(?:-\d{2}(?:-\d{2})?)?)$/.exec(s)?.slice(1)
  if (!parts) return null
  const a = parseStored(parts[0]), b = parseStored(parts[1])
  return a && b ? [a, b] : null
}

// ── Showing it ────────────────────────────────────────────────────────────────────────────────────────

const two = (n: number) => String(n).padStart(2, '0')
const cache = new Map<string, Intl.DateTimeFormat>()
const intl = (lang: Lang, month: 'long' | 'short', withDay: boolean, withYear = true) => {
  const key = `${lang}|${month}|${withDay}|${withYear}`
  let f = cache.get(key)
  if (!f) cache.set(key, f = new Intl.DateTimeFormat(LANGUAGES[lang]?.locale ?? 'en', { ...(withDay ? { day: 'numeric' as const } : {}), month, ...(withYear ? { year: 'numeric' as const } : {}), timeZone: 'UTC' }))
  return f
}
const ENGLISH = new Set<Lang>(['en', 'xx'])
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** The date in words ("8 August 1970", "8 августа 1970"): `Intl`'s own order and case, without the "г." Russian adds after a year. English is written here, day first, so that it reads the same in every engine. */
function words(p: DateParts, lang: Lang, month: 'long' | 'short', withYear = true) {
  if (ENGLISH.has(lang)) {
    const name = EN_MONTHS[(p.m ?? 1) - 1]
    return `${p.d ? `${p.d} ` : ''}${month === 'long' ? name : name.slice(0, 3)}${withYear ? ` ${p.y}` : ''}`
  }
  const at = new Date(Date.UTC(2000, (p.m ?? 1) - 1, p.d ?? 1))
  at.setUTCFullYear(p.y)
  const parts = intl(lang, month, p.d !== undefined, withYear).formatToParts(at)
  const last = withYear ? parts.map((x) => x.type).lastIndexOf('year') : parts.length - 1
  // French writes the first of a month as an ordinal ("1er mai"), which `Intl` leaves out.
  return parts.slice(0, last + 1).map((x) => (lang === 'fr' && x.type === 'day' && p.d === 1 ? '1er' : x.value)).join('')
}

function showParts(p: DateParts, style: DateStyle): string {
  const f = resolveFormat(style.format, style.lang)
  const y = String(p.y), mm = p.m ? two(p.m) : '', dd = p.d ? two(p.d) : ''
  let out: string
  if (!p.m) out = y
  else if (f === 'long' || f === 'short') out = words(p, style.lang, f === 'long' ? 'long' : 'short')
  else if (f === 'iso') out = [y.padStart(4, '0'), mm, dd].filter(Boolean).join('-')
  else if (f === 'mdy-slash') out = [mm, dd, y].filter(Boolean).join('/')
  else out = [dd, mm, y].filter(Boolean).join(f === 'dmy-dot' ? '.' : '/')
  return `${p.q}${out}`
}

/** One stored date as the reader reads it; a value that is not a date of the stored kinds comes back as it was written. */
export function formatDate(value: string, lang: Lang, opts: { format?: DateFormat } = {}): string {
  const text = (value ?? '').trim()
  if (!text) return ''
  const style: DateStyle = { format: opts.format ?? 'auto', lang }
  const one = parseStored(text)
  if (one) return showParts(one, style)
  const range = parseRange(text)
  if (range) return joinRange(range[0], range[1], style)
  return value
}

const bare = (p: DateParts) => !p.q && !p.m
function joinRange(a: DateParts, b: DateParts, style: DateStyle) {
  // Two bare years are one word, as they are written on a stone: 1941–1944.
  return bare(a) && bare(b) ? `${a.y}–${b.y}` : `${showParts(a, style)}${DASH}${showParts(b, style)}`
}

/** An entry or a union's two ends. With one end it is that date; with two equal ones it is one date. `open` ends a range that has a start only ("now"). */
export function formatDateRange(from: string, to: string | null | undefined, lang: Lang, opts: { format?: DateFormat; open?: string } = {}): string {
  const a = (from ?? '').trim(), b = (to ?? '').trim()
  const style: DateStyle = { format: opts.format ?? 'auto', lang }
  const shown = (v: string) => formatDate(v, style.lang, { format: style.format })
  if (a && b && a !== b) {
    const pa = parseStored(a), pb = parseStored(b)
    return pa && pb ? joinRange(pa, pb, style) : `${shown(a)}${DASH}${shown(b)}`
  }
  if (a && opts.open && !b) return `${shown(a)}${DASH}${opts.open}`
  return shown(a || b)
}

/** The format a style really shows, for a test or a note that says what a language does. */
export const shownFormat = (style: DateStyle): ShownFormat => resolveFormat(style.format, style.lang)

/** The day and month with no year ("3 April", "03.04"): the days that come round every year. */
export function formatDayMonth(month: number, day: number, style: DateStyle): string {
  const f = resolveFormat(style.format, style.lang)
  if (f === 'long' || f === 'short') {
    return words({ q: '', y: 2024, m: month, d: day }, style.lang, f === 'long' ? 'long' : 'short', false)
  }
  if (f === 'iso') return `${two(month)}-${two(day)}`
  if (f === 'mdy-slash') return `${two(month)}/${two(day)}`
  return `${two(day)}${f === 'dmy-dot' ? '.' : '/'}${two(month)}`
}

/** A moment (milliseconds) as a day, in the same style: for "created", "last used", "changed". The day is the one in UTC, so it never moves with a machine's zone. Use `local` for a moment that must read as the viewer's own day. */
export function formatMoment(ms: number, style: DateStyle, opts: { local?: boolean } = {}): string {
  const at = new Date(ms)
  const [y, m, d] = opts.local ? [at.getFullYear(), at.getMonth() + 1, at.getDate()] : [at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate()]
  return showParts({ q: '', y, m, d }, style)
}

// ── Reading what a person typed ───────────────────────────────────────────────────────────────────────

export type TypedDate = { ok: true; iso: string; changed: boolean } | { ok: false; reason: 'ambiguous' | 'invalid' | 'empty'; candidates?: string[] }

const iso = (y: number, m?: number, d?: number) => [String(y).padStart(4, '0'), m && two(m), d && two(d)].filter(Boolean).join('-')

/**
 * A date typed in the person's own format, as the stored form. Dotted dates read day first, always. A slash date reads in
 * the order the person's format states (DD/MM/YYYY or MM/DD/YYYY); when the format does not say, a day above 12 settles
 * it, and a date that could be either ("03/04/1970") is `ambiguous`: it is never guessed. A stored form, a free text and
 * a range pass unchanged (`changed: false`); only a numeric date in another order than the stored one is rewritten.
 */
export function parseTyped(text: string, style: DateStyle): TypedDate {
  const s = (text ?? '').trim()
  if (!s) return { ok: false, reason: 'empty' }
  if (parseStored(s) || parseRange(s)) return { ok: true, iso: s, changed: false }
  const q = /^[~<>]/.test(s) ? s[0] : ''
  const body = (q ? s.slice(1) : s).trim()
  // Year first: 1970/08/08 and 1970.08.08 are the same day in every order.
  let m = /^(\d{4})[/.](\d{1,2})(?:[/.](\d{1,2}))?$/.exec(body)
  if (m) return finish(q, +m[1], +m[2], m[3] ? +m[3] : undefined, s)
  m = /^(\d{1,2})([/\-])(\d{1,2})\2(\d{4})$/.exec(body)
  if (m) {
    const [a, b, y] = [+m[1], +m[3], +m[4]]
    const f = resolveFormat(style.format, style.lang)
    const order = f === 'mdy-slash' ? 'mdy' : f === 'dmy-slash' || f === 'dmy-dot' ? 'dmy' : null
    // The stated order first; a date that cannot be read that way but can the other (a month of 23) has only one meaning.
    if (order === 'dmy') return valid(y, b, a) || !valid(y, a, b) ? finish(q, y, b, a, s) : finish(q, y, a, b, s)
    if (order === 'mdy') return valid(y, a, b) || !valid(y, b, a) ? finish(q, y, a, b, s) : finish(q, y, b, a, s)
    // The format does not say: a number above 12 can only be the day; equal numbers are the same either way.
    if (a === b || a > 12) return finish(q, y, b, a, s)
    if (b > 12) return finish(q, y, a, b, s)
    const first = valid(y, b, a) ? iso(y, b, a) : null, second = valid(y, a, b) ? iso(y, a, b) : null
    return first && second ? { ok: false, reason: 'ambiguous', candidates: [q + first, q + second] } : finish(q, y, first ? b : a, first ? a : b, s)
  }
  m = /^(\d{1,2})[/\-](\d{4})$/.exec(body)
  if (m) return finish(q, +m[2], +m[1], undefined, s)
  // A date in words ("8 Aug 1970", "8 августа 1970"), when it is the whole text.
  const words = datesIn(body)
  if (words.length === 1 && words[0].start === 0 && words[0].end === body.length && words[0].month) return finish(q, words[0].year, words[0].month, words[0].day, s)
  const written = writtenDate(body)
  if (written) return finish(q, written.y, written.m, written.d, s)
  return { ok: false, reason: 'invalid' }
}
const finish = (q: string, y: number, m: number, d: number | undefined, _s: string): TypedDate => (valid(y, m, d) ? { ok: true, iso: `${q}${iso(y, m, d)}`, changed: true } : { ok: false, reason: 'invalid' })

/** The words a form's placeholder or a hint shows for a format: `DD.MM.YYYY`. */
export const FORMAT_PATTERN: Record<Exclude<DateFormat, 'auto'>, string> = { 'dmy-dot': 'DD.MM.YYYY', 'dmy-slash': 'DD/MM/YYYY', 'mdy-slash': 'MM/DD/YYYY', iso: 'YYYY-MM-DD', long: 'D MMMM YYYY' }

/** What a format is called to a person who has to tell an assistant what to expect. */
export const describeFormat = (style: DateStyle) => {
  const f = shownFormat(style)
  return f === 'short' ? 'D Mon YYYY (8 Aug 1970)' : FORMAT_PATTERN[f]
}

/** The order a person reads a numeric date in, for telling an assistant how to take what they type: `unstated` when their format has no numeric order (long, ISO, English words). */
export const dateOrder = (style: DateStyle): 'day-first' | 'month-first' | 'unstated' => {
  const f = shownFormat(style)
  return f === 'mdy-slash' ? 'month-first' : f === 'dmy-dot' || f === 'dmy-slash' ? 'day-first' : 'unstated'
}

/** What a tool is told about the person's dates: how they read and write them, and the one form every tool takes and returns. */
export const datesInfo = (style: DateStyle) => ({ format: describeFormat(style), order: dateOrder(style), language: style.lang, tools: 'ISO: YYYY-MM-DD, YYYY-MM or YYYY; ~ about, < before, > after' })

/**
 * What a date field saves from what was typed: one date in the stored form (`08.08.1970` → `1970-08-08`, `~03.1950` →
 * `~1950-03`), a range, a stored form and a free text unchanged. A slash date is read in the person's order, and
 * `ambiguous` when it could be two days: the field then keeps what was typed and says so.
 */
export function toStored(text: string, style: DateStyle): TypedDate {
  const s = (text ?? '').trim()
  const one = parseStored(s)
  if (one) {
    const out = `${one.q}${one.m ? iso(one.y, one.m, one.d) : String(one.y)}`
    return { ok: true, iso: out, changed: out !== s }
  }
  return parseTyped(s, style)
}

const clock = new Map<string, Intl.DateTimeFormat>()
/** The time of day of a moment, in the viewer's own zone: "14:32". */
export function formatTime(ms: number, lang: Lang): string {
  let f = clock.get(lang)
  if (!f) clock.set(lang, f = new Intl.DateTimeFormat(LANGUAGES[lang]?.locale ?? 'en', { hour: '2-digit', minute: '2-digit' }))
  return f.format(ms)
}

/** A moment as a day and a time ("23.08.1970 14:32"), the day in the person's format. */
export const formatStamp = (ms: number, style: DateStyle) => `${formatMoment(ms, style, { local: true })} ${formatTime(ms, style.lang)}`

/** Today in the viewer's own calendar, as a stored date (`2026-12-08`). */
export const localToday = (now = new Date()) => iso(now.getFullYear(), now.getMonth() + 1, now.getDate())

/** The same in every place a tool or a file needs the stored form: ISO, in English. */
export const ISO_STYLE: DateStyle = { format: 'iso', lang: 'en' }

/**
 * A stored text that has stored dates in it (a line written for a draft or the history, when nobody was reading it yet),
 * with each `1970-08-23` or `1970-08` in the reader's format. Anything else in the text stays exactly as it is.
 */
export function localiseDates(text: string, style: DateStyle): string {
  if (!text || shownFormat(style) === 'iso') return text
  return text.replace(/(?<![\d-])~?\d{4}-\d{2}(?:-\d{2})?(?![\d-])/g, (found) => formatDate(found, style.lang, { format: style.format }))
}
