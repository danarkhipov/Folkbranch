// Dates an agent or a form sends in the way people write them, brought to the stored form before they are saved. Tools
// take and return ISO (YYYY-MM-DD, YYYY-MM, YYYY, with ~ < >) whatever format the person reads dates in; a date written
// "08/08/1970" is read in that person's own order, and one that could be two days is refused, never guessed.
import { parseTyped, type DateStyle } from '../dates-format'
import { OpError } from './core'
import { impossibleDate } from './date-range'

/** The fields of an operation's input that hold a date. `value` does too, but only beside a `field` that names a date. */
const DATE_KEYS = new Set(['birthDate', 'deathDate', 'date', 'startDate', 'endDate', 'from', 'to', 'dateFrom', 'dateTo', 'toldOn', 'at'])
const DATE_FIELDS = new Set(['birthDate', 'deathDate'])

function one(key: string, text: string, style: DateStyle) {
  const r = parseTyped(text, style)
  if (r.ok) return r.iso
  if (r.reason === 'ambiguous') throw new OpError(400, `ambiguous date "${text}" in ${key}: it could be ${r.candidates!.join(' or ')}. Ask the person which one, then send it as YYYY-MM-DD`)
  // A day that is not on the calendar (30 February) is refused here as it is on a card, whatever the field.
  if (impossibleDate(text)) throw new OpError(400, '{date} is not a day on the calendar', { date: text.trim() })
  // A free text ("1883 or 1886", "spring 1900") stays as written.
  return text
}

/** The same input with every date field read in the person's format and written as stored. */
export function normaliseDates<T>(value: T, style: DateStyle): T {
  if (Array.isArray(value)) return value.map((v) => normaliseDates(v, style)) as T
  if (!value || typeof value !== 'object') return value
  const o = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) {
    const isDate = DATE_KEYS.has(k) || (k === 'value' && typeof o.field === 'string' && DATE_FIELDS.has(o.field))
    out[k] = typeof v === 'string' && isDate ? one(k, v, style) : normaliseDates(v, style)
  }
  return out as T
}
