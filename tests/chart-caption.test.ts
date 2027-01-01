import { expect, it } from 'vitest'
import { lifeLine } from '../components/graph-parts'
import { caption, cardText } from '../lib/chart-style'
import { LANGS } from '../lib/languages'
import type { Person } from '../lib/types'

const person = { givenName: 'Ия', surname: 'Ким', birthDate: '1930-03-02', deathDate: '1932-02-14', living: false } as Person
const ru = { lang: 'ru', format: 'auto' } as const

it('keeps years on the plate and formats dates separately for inspection', () => {
  const full = '02.03.1930–14.02.1932'
  expect(lifeLine(person, ru)).toEqual({ full, shown: '1930–1932', split: 'р. 02.03.1930\nум. 14.02.1932' })
  expect(lifeLine({ ...person, birthDate: '~1895-03-02' }, ru).shown).toBe('~1895–1932')
  expect(lifeLine({ ...person, birthDate: '', deathDate: '' }, ru).shown).toBe('')
})

it('distinguishes a lone birth from a lone death in every chart language', () => {
  const living = { ...person, living: true, birthDate: '1953', deathDate: '', deathYear: null }
  const death = { ...person, birthDate: '', deathDate: '1970' }
  expect(lifeLine(living, ru).shown).toBe('р. 1953')
  expect(lifeLine(death, ru).shown).toBe('ум. 1970')
  for (const lang of LANGS) {
    expect(lifeLine(living, { lang, format: 'long' }).shown).toMatch(/^\S+ 1953$/)
    expect(lifeLine(death, { lang, format: 'long' }).shown).toMatch(/^\S+ 1970$/)
  }
})

it('fits the printed column without splitting the date or dropping the lower inset', () => {
  expect(cardText(person, '', true).years).toBe('1930 – 1932')
  const plate = caption(cardText(person, '', true), true, 'serif', 'sans', (_, __, t) => t.length * 7)
  expect(plate.lines.map((l) => l.text)).toEqual(['Ия Ким', '1930 – 1932'])
  expect(plate.w).toBe(11 * 7 + 16)
  expect(plate.h).toBeCloseTo(5 + 18 + 3 + 14.4 + 6)
})
