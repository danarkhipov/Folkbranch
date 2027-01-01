// How a stored date reads on screen, and how a typed one is stored: every shape, in every language and every format.
// The numeric table is checked against the engine's own locale data, so a language cannot drift from what its readers know.
import { describe, expect, it } from 'vitest'
import {
  AUTO_FORMAT, DATE_FORMATS, FORMAT_PATTERN, ISO_STYLE, SAMPLE, dateOrder, datesInfo, describeFormat, formatDate, formatDateRange, formatDayMonth, formatMoment,
  localiseDates, localToday, parseStored, parseTyped, resolveFormat, toStored, type DateFormat, type DateStyle,
} from '../lib/dates-format'
import { LANGS, LANGUAGES, type Lang } from '../lib/languages'

const style = (format: DateFormat, lang: Lang = 'en'): DateStyle => ({ format, lang })

describe('the automatic format of each language', () => {
  const TABLE: Record<string, string> = { ru: 'dmy-dot', uk: 'dmy-dot', pl: 'dmy-dot', de: 'dmy-dot', es: 'dmy-slash', ca: 'dmy-slash', 'pt-BR': 'dmy-slash', it: 'dmy-slash', fr: 'dmy-slash', en: 'short' }
  it('is the table in the reply, for every language the picker offers', () => {
    for (const lang of LANGS) expect(resolveFormat('auto', lang), lang).toBe(TABLE[lang])
    expect(Object.keys(AUTO_FORMAT).sort()).toEqual(Object.keys(LANGUAGES).sort())
  })
  it('agrees with what the engine says about the order and the separator of the language', () => {
    const at = new Date(Date.UTC(1970, 7, 23))
    for (const lang of LANGS.filter((l) => TABLE[l] !== 'short')) {
      const parts = new Intl.DateTimeFormat(LANGUAGES[lang].locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).formatToParts(at)
      expect(parts.filter((p) => p.type !== 'literal').map((p) => p.type), lang).toEqual(['day', 'month', 'year'])
      const sep = parts.find((p) => p.type === 'literal')!.value
      expect(sep, lang).toBe(TABLE[lang] === 'dmy-dot' ? '.' : '/')
    }
  })
  it('does not use a numeric order for English, which has two (8/9 is August or September): its month is in letters', () => {
    expect(formatDate('1970-08-09', 'en')).toBe('9 Aug 1970')
    expect(formatDate('1970-08', 'en')).toBe('Aug 1970')
  })
})

describe('every stored shape, in every language, written the language\'s own way', () => {
  const FULL: Record<string, string> = { ru: '23.08.1970', uk: '23.08.1970', pl: '23.08.1970', de: '23.08.1970', es: '23/08/1970', ca: '23/08/1970', 'pt-BR': '23/08/1970', it: '23/08/1970', fr: '23/08/1970', en: '23 Aug 1970' }
  const MONTH: Record<string, string> = { ru: '08.1970', uk: '08.1970', pl: '08.1970', de: '08.1970', es: '08/1970', ca: '08/1970', 'pt-BR': '08/1970', it: '08/1970', fr: '08/1970', en: 'Aug 1970' }
  it.each(LANGS)('%s: a day, a month, a year, and the qualifiers', (lang) => {
    expect(formatDate('1970-08-23', lang)).toBe(FULL[lang])
    expect(formatDate('1970-08', lang)).toBe(MONTH[lang])
    expect(formatDate('1970', lang)).toBe('1970')
    expect(formatDate('~1930', lang)).toBe('~1930')
    expect(formatDate('<1900', lang)).toBe('<1900')
    expect(formatDate('>1900', lang)).toBe('>1900')
    expect(formatDate('~1970-08-23', lang)).toBe(`~${FULL[lang]}`)
    expect(formatDate('>1970-08', lang)).toBe(`>${MONTH[lang]}`)
  })
  it.each(LANGS)('%s: the older day-first form that file imports write reads the same as the ISO one', (lang) => {
    expect(formatDate('23.08.1970', lang)).toBe(formatDate('1970-08-23', lang))
    expect(formatDate('08.1970', lang)).toBe(formatDate('1970-08', lang))
    expect(formatDate('~23.08.1970', lang)).toBe(formatDate('~1970-08-23', lang))
  })
  it.each(LANGS)('%s: ranges keep their dash with room around dates and none between two years', (lang) => {
    expect(formatDate('1941–1944', lang)).toBe('1941–1944')
    expect(formatDate('1941-1944', lang)).toBe('1941–1944')
    expect(formatDate('1941-08-23–1944-05-01', lang)).toBe(`${formatDate('1941-08-23', lang)} – ${formatDate('1944-05-01', lang)}`)
    expect(formatDate('1900/1910', lang)).toBe('1900–1910')
    expect(formatDate('1900-05/1910', lang)).toBe(`${formatDate('1900-05', lang)} – 1910`)
  })
  it.each(LANGS)('%s: anything it cannot read comes back exactly as it was written', (lang) => {
    for (const text of ['1883 or 1886', 'spring 1900', 'ок. 1900', '1 мая 1900', 'between 1880 and 1885', '1970-13-01', '1970-02-30', '31.02.1970', '1970-8-23', '1970-08-23T10:00', '~', '??', '0099', '12/05/1970', '  odd  ']) expect(formatDate(text, lang), text).toBe(text)
    expect(formatDate('', lang)).toBe('')
  })
})

describe('every format, the same sample', () => {
  const SAMPLES: Record<DateFormat, Record<string, string>> = {
    auto: { ru: '23.08.1970', en: '23 Aug 1970', de: '23.08.1970', fr: '23/08/1970' },
    'dmy-dot': { ru: '23.08.1970', en: '23.08.1970', fr: '23.08.1970' },
    'dmy-slash': { ru: '23/08/1970', en: '23/08/1970' },
    'mdy-slash': { ru: '08/23/1970', en: '08/23/1970' },
    iso: { ru: '1970-08-23', en: '1970-08-23', fr: '1970-08-23' },
    long: { en: '23 August 1970', ru: '23 августа 1970', uk: '23 серпня 1970', de: '23. August 1970', es: '23 de agosto de 1970', fr: '23 août 1970', it: '23 agosto 1970', pl: '23 sierpnia 1970', 'pt-BR': '23 de agosto de 1970', ca: '23 d’agost del 1970' },
  }
  for (const [format, byLang] of Object.entries(SAMPLES)) {
    it(`${format}`, () => { for (const [lang, want] of Object.entries(byLang)) expect(formatDate(SAMPLE, lang as Lang, { format: format as DateFormat }), `${format} ${lang}`).toBe(want) })
  }
  it('writes the month and the year in each format', () => {
    expect(formatDate('1970-08', 'ru', { format: 'dmy-dot' })).toBe('08.1970')
    expect(formatDate('1970-08', 'ru', { format: 'mdy-slash' })).toBe('08/1970')
    expect(formatDate('1970-08', 'ru', { format: 'iso' })).toBe('1970-08')
    expect(formatDate('1970-08', 'ru', { format: 'long' })).toBe('август 1970')
    expect(formatDate('1970-08', 'en', { format: 'long' })).toBe('August 1970')
    for (const f of DATE_FORMATS) expect(formatDate('1970', 'ru', { format: f })).toBe('1970')
  })
  it('does not depend on the machine: the same text in any time zone', () => {
    const before = process.env.TZ
    for (const tz of ['UTC', 'Pacific/Auckland', 'America/Los_Angeles']) {
      process.env.TZ = tz
      expect(formatDate('1970-01-01', 'en', { format: 'long' })).toBe('1 January 1970')
      expect(formatDate('1999-12-31', 'ru', { format: 'dmy-dot' })).toBe('31.12.1999')
    }
    process.env.TZ = before
  })
  it('keeps a pair of ends together: two years are one word, a full date gets room around the dash', () => {
    expect(formatDateRange('1856', '1859', 'es')).toBe('1856–1859')
    expect(formatDateRange('1856', undefined, 'es')).toBe('1856')
    expect(formatDateRange('1856', '1856', 'es')).toBe('1856')
    expect(formatDateRange('1856-07-17', '1859-04-01', 'es', { format: 'auto' })).toBe('17/07/1856 – 01/04/1859')
    expect(formatDateRange('1856-07', '1857', 'en', { format: 'auto' })).toBe('Jul 1856 – 1857')
    expect(formatDateRange('1970-08-08', '', 'ru', { format: 'auto', open: 'н. в.' })).toBe('08.08.1970 – н. в.')
    expect(formatDateRange('', '1990', 'ru')).toBe('1990')
  })
  it('writes a day of the year and a moment the same way', () => {
    expect(formatDayMonth(8, 23, style('auto', 'ru'))).toBe('23.08')
    expect(formatDayMonth(8, 23, style('mdy-slash'))).toBe('08/23')
    expect(formatDayMonth(8, 23, style('iso'))).toBe('08-23')
    expect(formatDayMonth(8, 3, style('long', 'en'))).toBe('3 August')
    expect(formatMoment(Date.UTC(1970, 7, 23, 12), style('auto', 'de'))).toBe('23.08.1970')
    expect(localToday(new Date(2026, 11, 8))).toBe('2026-12-08')
  })
})

describe('the first day of a month', () => {
  it('is written "1er" in French, in letters only, and reads back', () => {
    expect(formatDate('1950-05-01', 'fr', { format: 'long' })).toBe('1er mai 1950')
    expect(formatDate('1950-05-02', 'fr', { format: 'long' })).toBe('2 mai 1950')
    expect(formatDate('1950-05-01', 'fr')).toBe('01/05/1950')
    expect(toStored('1er mai 1950', { format: 'long', lang: 'fr' })).toMatchObject({ ok: true, iso: '1950-05-01' })
  })
})

describe('reading what was typed', () => {
  const ok = (text: string, s: DateStyle) => { const r = parseTyped(text, s); return r.ok ? r.iso : r.reason }
  it('a dotted date is day first in every format', () => {
    for (const f of DATE_FORMATS) expect(ok('08.07.1970', style(f, 'en')), f).toBe('08.07.1970')
    expect(toStored('08.07.1970', style('mdy-slash'))).toEqual({ ok: true, iso: '1970-07-08', changed: true })
  })
  it('a slash date follows the order the format states', () => {
    expect(ok('03/04/1970', style('dmy-slash'))).toBe('1970-04-03')
    expect(ok('03/04/1970', style('mdy-slash'))).toBe('1970-03-04')
    expect(ok('03/04/1970', style('auto', 'fr'))).toBe('1970-04-03')
    expect(ok('03/04/1970', style('auto', 'ru'))).toBe('1970-04-03')
    expect(ok('3/4/1970', style('mdy-slash'))).toBe('1970-03-04')
  })
  it('the same string gives different days under different formats, and an ambiguity where the format does not say', () => {
    for (const s of [style('auto', 'en'), style('iso', 'ru'), style('long', 'de')]) {
      const r = parseTyped('03/04/1970', s)
      expect(r, JSON.stringify(s)).toEqual({ ok: false, reason: 'ambiguous', candidates: ['1970-04-03', '1970-03-04'] })
    }
  })
  it('a number above 12 settles it, and equal numbers are one day either way', () => {
    for (const s of [style('auto', 'en'), style('iso', 'ru')]) {
      expect(ok('23/08/1970', s)).toBe('1970-08-23')
      expect(ok('08/23/1970', s)).toBe('1970-08-23')
      expect(ok('05/05/1970', s)).toBe('1970-05-05')
    }
  })
  it('a day that does not exist is not a date: it stays as typed', () => {
    for (const text of ['31/02/1970', '13/13/1970', '00/05/1970', '30.02.1970x']) expect(['invalid', 'ambiguous']).toContain(ok(text, style('dmy-slash')))
    expect(parseTyped('31/02/1970', style('dmy-slash'))).toEqual({ ok: false, reason: 'invalid' })
    expect(toStored('31/02/1970', style('dmy-slash')).ok).toBe(false)
  })
  it('keeps a qualifier and reads a month and a year, and year-first forms', () => {
    expect(ok('~03/04/1970', style('dmy-slash'))).toBe('~1970-04-03')
    expect(ok('>08/1970', style('dmy-slash'))).toBe('>1970-08')
    expect(ok('1970/08/23', style('mdy-slash'))).toBe('1970-08-23')
    expect(ok('1970.08', style('auto', 'ru'))).toBe('1970-08')
  })
  it('reads a date written out in words when it is the whole text', () => {
    expect(ok('8 Aug 1970', style('auto', 'en'))).toBe('1970-08-08')
    expect(ok('8 августа 1970', style('auto', 'ru'))).toBe('1970-08-08')
    expect(ok('12 de marzo de 1890', style('auto', 'es'))).toBe('1890-03-12')
    expect(ok('born 8 Aug 1970', style('auto', 'en'))).toBe('invalid')
  })
  it('a stored form, a range and a free text pass unchanged', () => {
    for (const text of ['1970', '1970-08', '1970-08-23', '~1930', '1941–1944', '1883 or 1886']) {
      const r = parseTyped(text, style('dmy-slash'))
      if (r.ok) expect(r).toEqual({ ok: true, iso: text, changed: false })
      else expect(r.reason).toBe('invalid')
    }
  })
  it('round trip: what the format writes, the format reads back as the stored date', () => {
    for (const lang of LANGS) {
      for (const format of ['auto', 'dmy-dot', 'dmy-slash', 'mdy-slash', 'iso'] as DateFormat[]) {
        const s = style(format, lang)
        for (const stored of ['1970-08-23', '1970-08', '1970', '~1970-08-23', '>1970-08', '1999-12-31']) {
          const shown = formatDate(stored, lang, { format })
          const back = toStored(shown, s)
          // The words of "short" are not typed back by number, but they are read as words; every numeric form is read exactly.
          expect(back.ok && back.iso, `${lang} ${format} ${stored} → ${shown}`).toBe(stored)
        }
      }
    }
  })
  it('empty input is empty, and ISO text keeps its own form', () => {
    expect(parseTyped('  ', style('auto', 'ru'))).toEqual({ ok: false, reason: 'empty' })
    expect(parseStored('1970-08-23')).toEqual({ q: '', y: 1970, m: 8, d: 23 })
    expect(parseStored('1970-02-30')).toBeNull()
  })
})

describe('the texts that carry a date for later', () => {
  it('turns the ISO dates in a stored line into the reader\'s format and touches nothing else', () => {
    const line = 'Marriage 1950-06-12, moved 1951-03, ref 1950-1960, id 20211-05-01, phone 555-1234'
    expect(localiseDates(line, style('auto', 'ru'))).toBe('Marriage 12.06.1950, moved 03.1951, ref 1950-1960, id 20211-05-01, phone 555-1234')
    expect(localiseDates(line, style('iso', 'ru'))).toBe(line)
    expect(localiseDates('', style('auto', 'ru'))).toBe('')
  })
  it('tells an assistant how the person reads dates, and what the tools take', () => {
    expect(datesInfo(style('dmy-dot', 'ru'))).toMatchObject({ format: 'DD.MM.YYYY', order: 'day-first' })
    expect(datesInfo(style('mdy-slash', 'en'))).toMatchObject({ format: 'MM/DD/YYYY', order: 'month-first' })
    expect(datesInfo(style('auto', 'en'))).toMatchObject({ order: 'unstated' })
    expect(dateOrder(style('iso'))).toBe('unstated')
    expect(describeFormat(style('long', 'ru'))).toBe(FORMAT_PATTERN.long)
    expect(ISO_STYLE).toEqual({ format: 'iso', lang: 'en' })
  })
})
