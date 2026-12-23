// Cards show years at rest and the complete formatted text on inspection.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CARD_DOT, CARD_FACE, CARD_FULL, PersonCard, type CardDetail } from '../components/graph-parts'
import type { DateFormat, DateStyle } from '../lib/dates-format'
import { lifeParts, type Person } from '../lib/types'

const person = (over: Partial<Person>) => ({ id: 'p1', hidden: false, givenName: 'Anna', surname: 'Reed', living: false, avatarMediaId: 'm1', updatedAt: 1, ...over }) as unknown as Person

describe('lifeParts', () => {
  const style = { format: 'dmy-dot' as DateFormat, lang: 'ru' as const }
  it('writes full dates, months and years in the chosen format and marks them whole', () => {
    expect(lifeParts(person({ birthDate: '1976-03-14', deathDate: '2020-11-02' }), '?', 'н. в.', style)).toEqual([{ text: '14.03.1976', whole: true }, { text: '02.11.2020', whole: true }])
    expect(lifeParts(person({ birthDate: '1976-03', living: true }), '?', 'н. в.', style)).toEqual([{ text: '03.1976', whole: true }, { text: 'н. в.', whole: false }])
    expect(lifeParts(person({ birthDate: '1976', deathDate: '' }), '?', 'н. в.', style)).toEqual([{ text: '1976', whole: true }, { text: '?', whole: false }])
  })
  it('leaves free text as written and not whole, so it wraps as before', () => {
    for (const text of ['ca. 1876', 'between 1880 and 1885', '1 мая 1900', '1976-3-14', '1976-03-14T10:00']) expect(lifeParts(person({ birthDate: text, deathDate: '1950' }), '?', 'now', style)[0]).toEqual({ text, whole: false })
  })
  it('is nothing for a person with no dates', () => { expect(lifeParts(person({}), '?', 'now', style)).toEqual([]) })
})

const card = (over: Partial<Person>, dates: DateStyle = { format: 'dmy-dot', lang: 'ru' }, detail: CardDetail = CARD_FULL) => renderToStaticMarkup(createElement(PersonCard, {
  p: person(over), detail, left: 0, top: 0, className: 'pcard', selected: false, canEdit: false, rootsBelow: false, lang: 'en', dates,
  acts: { current: {} } as never,
}))
const yearsOf = (html: string) => {
  const [, full, shown] = html.match(/<div class="yr"(?: data-full="([^"]*)")?(?: data-split="[^"]*")?><span>(.*?)<\/span><\/div>/)!
  return { shown, full }
}

describe('the years line on a card', () => {
  const born = { birthDate: '1976-03-14', deathDate: '2020-11-02' }
  it('shows only years and keeps both full dates for inspection', () => {
    expect(yearsOf(card(born))).toEqual({ shown: '1976–2020', full: '14.03.1976–02.11.2020' })
  })
  it('uses the localized birth label in both versions for a living person', () => {
    expect(yearsOf(card({ birthDate: '1970-08-08', living: true }))).toEqual({ shown: 'р. 1970', full: 'р. 08.08.1970' })
  })
  it('applies the chosen date format only on inspection', () => {
    for (const [format, lang, full] of [
      ['mdy-slash', 'en', '03/14/1976–11/02/2020'],
      ['iso', 'ru', '1976-03-14–2020-11-02'],
      ['auto', 'en', '14 Mar 1976–2 Nov 2020'],
      ['long', 'ru', '14 марта 1976–2 ноября 2020'],
    ] as const) expect(yearsOf(card(born, { format, lang }))).toEqual({ shown: '1976–2020', full })
  })
  it('preserves the entire free text behind the years', () => {
    const birthDate = 'sometime in the spring of the year 1876 or so'
    expect(yearsOf(card({ birthDate, deathDate: 'before 1950' }))).toEqual({ shown: '1876–1950', full: `${birthDate}–before 1950` })
  })
  it('formats only the real date of a mixed pair', () => {
    expect(yearsOf(card({ birthDate: 'ca. 1876', deathDate: '1950-03-14' }))).toEqual({ shown: '1876–1950', full: 'ca. 1876–14.03.1950' })
  })
})

it('seen from afar keeps a named keyboard target and the face, with no caption; as a dot, the target alone', () => {
  const data = { birthDate: '1876', deathDate: '1950' }
  for (const detail of [CARD_FACE, CARD_DOT] as const) {
    const html = card(data, undefined, detail)
    expect(html).toContain('role="button" tabindex="0"')
    expect(html).toMatch(/aria-label="Anna Reed, 1876.*1950"/)
    expect(html).not.toMatch(/class="cap|class="yr"/)
    expect(html.includes('class="portrait"')).toBe(detail === CARD_FACE)
  }
})
