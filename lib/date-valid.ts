// Whether a written date names a day that is on the calendar. This is the one answer: the card's warning, the server's
// refusal, the stored-date reader and the three date boxes all take it from here. Pure.

export function daysIn(y: number, m: number) {
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0
}

export const realDay = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m)

/** Month names by their first letters, in the archive's languages: a written month is told from its stem, in any case. */
const MONTHS: [RegExp, number][] = [
  [/^(jan|янв|gen|ene|jän)/i, 1], [/^(feb|фев|fév|fev)/i, 2], [/^(mar|мар|mär)/i, 3], [/^(apr|апр|abr|avr)/i, 4], [/^(may|мая|май|mai|mag|maj|maig)/i, 5], [/^(jun|июн|giu|juin|juni)/i, 6],
  [/^(jul|июл|lug|juil|juli)/i, 7], [/^(aug|авг|ago|août|aout)/i, 8], [/^(sep|сен|set)/i, 9], [/^(oct|окт|ott|okt)/i, 10], [/^(nov|ноя)/i, 11], [/^(dec|дек|dic|déc|dez|des)/i, 12],
]
const monthOf = (w: string) => MONTHS.find(([re]) => re.test(w))?.[1] ?? 0

/** A date in digits anywhere in a text: day first ("31.02.1950", "31/02/1950") or year first ("1950-02-31", "1950/02/31"). */
const DIGITS = /(?<!\d)(?:(\d{1,2})([./-])(\d{1,2})\2(\d{4})|(\d{4})([./-])(\d{1,2})\6(\d{1,2}))(?!\d)/g

/**
 * A month that is none in a date with no day: "1950-13", "1950-00", "13.1950". Two numbers with a dash or a slash may be years
 * instead ("1941-45", "1905/13"): the second then goes on from the first, and that is no mistake.
 */
function impossibleMonth(date: string): number | null {
  const m = /^(?:(\d{4})([./-])(\d{1,2})|(\d{1,2})[./-](\d{4}))$/.exec(date)
  if (!m) return null
  const year = +(m[1] ?? m[5]), month = +(m[3] ?? m[4])
  if (month >= 1 && month <= 12) return null
  return m[1] && m[2] !== '.' && month > year % 100 ? null : year
}

const bare = (s: string) => s.replace(/^[~<>]\s*/, '').replace(/\s*(?:года|г)?\.?$/, '')

/**
 * The year of the first written day that no calendar has; null when there is none. Dotted dates are day first. With a
 * slash or a dash the two numbers may stand either way round ("12/31/1950"), so it is wrong only when neither order works.
 * A month in words, and one with no day, is read when the date is the whole text or an end of a range (a "~", "<", ">" or "г." aside).
 */
export function impossibleDay(text: string): number | null {
  const s = (text ?? '').trim()
  for (const m of s.matchAll(DIGITS)) {
    if (m[5]) { if (!realDay(+m[5], +m[7], +m[8])) return +m[5]; continue }
    const [a, b, y] = [+m[1], +m[3], +m[4]]
    if (!realDay(y, b, a) && (m[2] === '.' || !realDay(y, a, b))) return y
  }
  for (const end of s.split(/\s*[–—]\s*|\s+-\s+/)) { const y = impossibleMonth(bare(end)); if (y !== null) return y }
  const words = bare(s)
  const dm = /^(\d{1,2})\s+(?:de\s+|d['’]\s*)?(\p{L}+)\.?,?\s+(?:del?\s+)?(\d{4})$/u.exec(words)
  if (dm && monthOf(dm[2])) return realDay(+dm[3], monthOf(dm[2]), +dm[1]) ? null : +dm[3]
  const md = /^(\p{L}+)\.?\s+(\d{1,2}),?\s+(\d{4})$/u.exec(words)
  if (md && monthOf(md[1])) return realDay(+md[3], monthOf(md[1]), +md[2]) ? null : +md[3]
  return null
}
