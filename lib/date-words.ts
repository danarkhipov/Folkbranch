// A date written out in words in any of the interface's languages: "8 février 1950", "8. Februar 1950", "8 серпня 1950",
// "Aug 8, 1970". The month names are the ones each language's browser writes, so there is no table to keep up. Only the
// whole text counts, and only a month named in full or by its usual short form: anything else stays as it was written. Pure.
import { LANGUAGES } from './languages'

let months: Map<string, number> | undefined

function monthNames() {
  const out = new Map<string, number>()
  const unclear = new Set<string>()
  for (const { locale } of Object.values(LANGUAGES)) {
    for (const month of ['long', 'short'] as const) {
      // With a day beside it and alone: some languages write the two differently.
      for (const day of ['numeric', undefined] as const) {
        const format = new Intl.DateTimeFormat(locale, { month, day, timeZone: 'UTC' })
        for (let m = 1; m <= 12; m++) {
          const name = format.formatToParts(Date.UTC(2000, m - 1, 2)).find((p) => p.type === 'month')!.value.toLowerCase().replace(/\.$/, '')
          if (/^\d/.test(name)) continue
          if ((out.get(name) ?? m) !== m) unclear.add(name)
          out.set(name, m)
        }
      }
    }
  }
  for (const name of unclear) out.delete(name)
  return out
}

export function writtenDate(text: string): { y: number; m: number; d?: number } | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const month = (word: string) => (months ??= monthNames()).get(word)
  const found = (y: string, name: string, d?: string) => { const m = month(name); return m ? { y: +y, m, ...(d ? { d: +d } : {}) } : null }
  // "8 février 1950", "8. Februar 1950", "1er mai 1950", "8 de agosto de 1950".
  let p = /^(\d{1,2})(?:\.|er|º)? (?:de |d['’] ?)?(\p{L}+)\.?,? (?:de |del )?(\d{4})$/u.exec(s)
  if (p) return found(p[3], p[2], p[1])
  // "Aug 8, 1970".
  p = /^(\p{L}+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/u.exec(s)
  if (p) return found(p[3], p[1], p[2])
  // "février 1950".
  p = /^(\p{L}+)\.?,? (\d{4})$/u.exec(s)
  return p ? found(p[2], p[1]) : null
}
