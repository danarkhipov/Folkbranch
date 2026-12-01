// The years line of a tree card. Dates are free text: only an ISO date (1976-03-14, 1976-03) is kept from breaking inside; any other text wraps as before.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PersonCard, lifeLineParts } from '../components/graph-parts'
import type { Person } from '../lib/types'

describe('lifeLineParts', () => {
  it('marks full ISO dates, year and month or year, month and day, and splits the pair at the dash', () => {
    expect(lifeLineParts('1976-03-14 – 2020-11-02')).toEqual([{ text: '1976-03-14', whole: true }, { text: '2020-11-02', whole: true }])
    expect(lifeLineParts('1976-03 – now')).toEqual([{ text: '1976-03', whole: true }, { text: 'now', whole: false }])
  })
  it('leaves free text alone: a null means the line is shown as plain text and wraps freely', () => {
    for (const line of ['1976 – 2020', 'ca. 1876 – before 1950', 'between 1880 and 1885 – 1 мая 1900', '1976-03-14T10:00 – ?', '1976-3-14 – ?', '']) expect(lifeLineParts(line)).toBeNull()
  })
  it('keeps free text beside an ISO date breakable, and does not take an ISO-looking word inside text', () => {
    expect(lifeLineParts('ca. 1876 – 1950-03-14')).toEqual([{ text: 'ca. 1876', whole: false }, { text: '1950-03-14', whole: true }])
    expect(lifeLineParts('about 1876-03-14 – ?')).toBeNull()
  })
})

const card = (over: Partial<Person>) => renderToStaticMarkup(createElement(PersonCard, {
  p: { id: 'p1', hidden: false, givenName: 'Anna', surname: 'Reed', living: false, avatarMediaId: 'm1', updatedAt: 1, ...over } as unknown as Person,
  left: 0, top: 0, className: 'pcard', selected: false, canEdit: false, rootsBelow: false, lang: 'en',
  acts: { current: {} } as never,
}))
const yearsOf = (html: string) => html.match(/<div class="yr">(.*?)<\/div>/)![1]

describe('the years line on a card', () => {
  it('wraps each ISO date in a no-break span and joins the pair with a no-break space and the dash', () => {
    expect(yearsOf(card({ birthDate: '1976-03-14', deathDate: '2020-11-02' }))).toBe('<span class="d">1976-03-14</span>\u00a0– <span class="d">2020-11-02</span>')
  })
  it('shows free text exactly as before, in no no-break span, however long', () => {
    const html = yearsOf(card({ birthDate: 'sometime in the spring of the year 1876 or so', deathDate: 'before 1950' }))
    expect(html).toBe('sometime in the spring of the year 1876 or so – before 1950')
    expect(html).not.toContain('class="d"')
  })
  it('keeps only the ISO date of a mixed pair whole', () => {
    expect(yearsOf(card({ birthDate: 'ca. 1876', deathDate: '1950-03-14' }))).toBe('ca. 1876\u00a0– <span class="d">1950-03-14</span>')
  })
})
