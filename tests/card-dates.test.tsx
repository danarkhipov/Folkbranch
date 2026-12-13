// The years line of a tree card, in the format the person reads dates in. A real date never breaks inside; the pair breaks only after the dash; free text wraps as it always did.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PersonCard } from '../components/graph-parts'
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

const card = (over: Partial<Person>, dates: DateStyle = { format: 'dmy-dot', lang: 'ru' }, overview = false) => renderToStaticMarkup(createElement(PersonCard, {
  p: person(over), overview, left: 0, top: 0, className: 'pcard', selected: false, canEdit: false, rootsBelow: false, lang: 'en', dates,
  acts: { current: {} } as never,
}))
const yearsOf = (html: string) => html.match(/<div class="yr">(.*?)<\/div>/)![1]

describe('the years line on a card', () => {
  it('wraps each date in a no-break span and joins the pair with a no-break space and the dash', () => {
    expect(yearsOf(card({ birthDate: '1976-03-14', deathDate: '2020-11-02' }))).toBe('<span class="d">14.03.1976</span> – <span class="d">02.11.2020</span>')
  })
  it('shows a living person as one date and the open end (08.08.1970 – now), never ISO', () => {
    const html = yearsOf(card({ birthDate: '1970-08-08', living: true }))
    expect(html).toBe('<span class="d">08.08.1970</span>\u00a0– now')
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  })
  it('follows the format: the same date four ways', () => {
    const born = { birthDate: '1976-03-14', deathDate: '2020-11-02' }
    expect(yearsOf(card(born, { format: 'mdy-slash', lang: 'en' }))).toContain('03/14/1976')
    expect(yearsOf(card(born, { format: 'iso', lang: 'ru' }))).toContain('1976-03-14')
    expect(yearsOf(card(born, { format: 'auto', lang: 'en' }))).toContain('14 Mar 1976')
    expect(yearsOf(card(born, { format: 'long', lang: 'ru' }))).toContain('14 марта 1976')
  })
  it('shows free text exactly as before, in no no-break span, however long', () => {
    const html = yearsOf(card({ birthDate: 'sometime in the spring of the year 1876 or so', deathDate: 'before 1950' }))
    expect(html).toBe('sometime in the spring of the year 1876 or so\u00a0– before 1950')
    expect(html).not.toContain('class="d"')
  })
  it('keeps only the real date of a mixed pair whole', () => {
    expect(yearsOf(card({ birthDate: 'ca. 1876', deathDate: '1950-03-14' }))).toBe('ca. 1876 – <span class="d">14.03.1950</span>')
  })
})

it('keeps a named keyboard target without images or hidden captions at overview scale', () => {
  const data = { birthDate: '1876', deathDate: '1950' }
  const overview = card(data, undefined, true)
  expect(overview).toContain('role="button" tabindex="0"')
  expect(overview).toMatch(/aria-label="Anna Reed, 1876.*1950"/)
  expect(overview).not.toMatch(/<img|class="cap|class="yr"/)
  expect(card(data)).toContain('/api/v1/persons/p1/avatar')
})
