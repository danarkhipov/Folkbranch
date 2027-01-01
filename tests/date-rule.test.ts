// One answer to "is this a real date" (lib/date-valid.ts) for the card, the server and the calendar. Invented dates only.
import { describe, expect, it } from 'vitest'
import { dateProblem } from '../lib/date-checks'
import { impossibleDay } from '../lib/date-valid'
import { comingDays } from '../lib/family-dates'
import { mapTimeline } from '../lib/map/map-timeline'
import { impossibleDate } from '../lib/ops/date-range'
import type { Graph, Person } from '../lib/types'

const serverRefuses = (s: string) => impossibleDate(s) !== null
const cardWarns = (s: string) => dateProblem(s, 'birth', { born: null, died: null }, 2026)?.kind === 'no-such-day'
const person = (birthDate: string) => ({ id: 'p', givenName: 'Ilse', surname: 'Marchbanks', birthDate, deathDate: '', living: true, facts: [] }) as unknown as Person
const remindsEveryYear = (s: string) => comingDays({ persons: [person(s)], parentChild: [], unions: [] } as Graph, new Date(2026, 0, 1), 400).length > 0

// written, a day no calendar has, a birthday is announced
const TABLE: [string, boolean, boolean][] = [
  ['31.02.1950', true, false],
  ['31/02/1950', true, false],
  ['02/31/1950', true, false],
  ['31-02-1950', true, false],
  ['1950-02-30', true, false],
  ['1950/02/31', true, false],
  ['1950.02.31', true, false],
  ['31 February 1950', true, false],
  ['31 февраля 1950', true, false],
  ['~31.02.1950', true, false],
  ['12.03.1950', false, true],
  ['1950-03-12', false, true],
  ['12/31/1950', false, false],
  ['12 марта 1950 г.', false, true],
  ['12 March 1950', false, true],
  ['~1950-03-12', false, false],
  ['<1950-03-12', false, false],
  ['>1950-03-12', false, false],
  ['about 12 March 1950', false, false],
  ['12.03.1950?', false, false],
  ['12.03.1950 – 15.03.1950', false, false],
  ['12.03.1950 or 1951', false, false],
  // No day, and a month that is none.
  ['1950-13', true, false],
  ['1950-00', true, false],
  ['1950.13', true, false],
  ['1950/13', true, false],
  ['13.1950', true, false],
  ['00.1950', true, false],
  ['13/1950', true, false],
  ['~1950-13', true, false],
  ['13.1950 г.', true, false],
  ['1950-13 – 1951-02', true, false],
  ['1950-12', false, false],
  ['12.1950', false, false],
  // Years, not months: the second goes on from the first.
  ['1950-1953', false, false],
  ['1941-45', false, false],
  ['1941/45', false, false],
  ['1905-13', false, false],
  ['1950 – 1953', false, false],
  ['1950–53', false, false],
  ['1950', false, false],
  ['spring 1950', false, false],
]

describe('a written date', () => {
  it.each(TABLE)('%s', (written, wrong, reminded) => {
    // The card's warning and the server's refusal are one judgement.
    expect([impossibleDay(written) !== null, serverRefuses(written), cardWarns(written), remindsEveryYear(written)]).toEqual([wrong, wrong, wrong, reminded])
  })
})

const after = { born: 1900, died: 1950 }
const cardAllows = (what: string) => dateProblem('1951', 'fact', { ...after, what }, 2026) === null
const place = { id: 'x', name: 'Oakham', kind: '', parentId: null, otherNames: [], lat: 1, lon: 1, note: '', updatedAt: 0 }
const mapKeeps = (what: string) => {
  const p = { ...person('1900'), living: false, birthYear: 1900, birthPlace: 'Oakham', deathDate: '1950', deathYear: 1950, deathPlace: '', facts: [{ kind: what, date: '1951', place: 'Oakham', note: '' }] }
  return !mapTimeline({ persons: [p], parentChild: [], unions: [] } as Graph, [place]).missing.some((m) => m.gap === 'outside-span')
}

// an event a year after a death, on the card and on the map
const AFTER: [string, boolean][] = [
  ['Burial', true], ['Probate', true], ['Похороны', true], ['Погребение', true], ['Кремация', true],
  ['Cremation', true], ['Cremación', true], ['Herencia', true], ['Sepultura', true], ['Successió', true], ['Work', false],
]

describe('what may follow a death', () => {
  it.each(AFTER)('%s', (what, ok) => expect([cardAllows(what), mapKeeps(what)]).toEqual([ok, ok]))
})
