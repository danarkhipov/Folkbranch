// Dates older versions kept as they were typed or imported must be read like today's stored form: nothing is rewritten,
// so sorting, ages, search, the calendar and the family file each have to read both. Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import { exactDay, familyCalendar, familyNumbers } from '../lib/family-dates'
import { toGedDate } from '../lib/gedcom-dates'
import { setSetting } from '../lib/ops/app-config'
import type { Actor } from '../lib/ops/core'
import { createPerson, getGraph } from '../lib/ops/people'
import { searchPeople } from '../lib/ops/people-search'

const owner: Actor = { userId: 'u-dates', name: 'Owner', role: 'owner', personId: null }
/** Born the same day, each written the way some version of the app left it. */
const BORN = ['1890-03-08', '08.03.1890', '8.3.1890', '8 марта 1890', '8 marca 1890', '8. März 1890', '8 mars 1890', '8 березня 1890']
/** Known to the month only. */
const MONTH = ['1891-04', '04.1891', '4.1891', 'апрель 1891']
const ids = new Map<string, string>()

beforeAll(() => {
  setSetting('language', 'ru')
  for (const [i, birthDate] of [...BORN, ...MONTH].entries()) ids.set(birthDate, createPerson(owner, { givenName: `Дата${'абвгдежзиклмнопр'[i]}`, surname: 'Пробная', birthDate, deathDate: '01.05.1950' }).id)
})

const person = (date: string) => getGraph(owner).persons.find((p) => p.id === ids.get(date))!
const found = (query: string) => searchPeople(owner, query, 50).map((r) => r.personId)

describe('a date kept in an older form', () => {
  it('gives the same year, so the same order and age', () => {
    for (const date of BORN) expect(person(date), date).toMatchObject({ birthDate: date, birthYear: 1890, deathYear: 1950 })
    for (const date of MONTH) expect(person(date).birthYear, date).toBe(1891)
    expect(familyNumbers(getGraph(owner)).oldest?.age).toBe(60)
  })

  it('comes round in the calendar when its day is certain', () => {
    for (const date of BORN) expect(exactDay(date), date).toEqual({ year: 1890, month: 3, day: 8 })
    expect(familyCalendar(getGraph(owner), (k) => k).match(/DTSTART;VALUE=DATE:189003\d\d/g)).toHaveLength(BORN.length)
    // Not to the day, or two years: nothing to remind of. A date with slashes is kept as words (tests/date-rule.test.ts).
    for (const date of ['08/03/1890', '1941-45', ...MONTH]) expect(exactDay(date), date).toBeNull()
  })

  it('is found by its day and month, however it was written', () => {
    for (const query of ['08.03.1890', '1890-03-08', '8 марта 1890']) {
      const hits = found(query)
      for (const date of BORN) expect(hits, `${query} → ${date}`).toContain(ids.get(date))
    }
    for (const query of ['04.1891', '1891-04', 'апрель 1891']) {
      const hits = found(query)
      for (const date of MONTH) expect(hits, `${query} → ${date}`).toContain(ids.get(date))
    }
  })

  it('leaves in a family file as a date, or in its own words where it always did', () => {
    for (const date of ['1890-03-08', '08.03.1890', '8.3.1890']) expect(toGedDate(date, 'ru'), date).toBe('8 MAR 1890')
    for (const date of MONTH.slice(0, 3)) expect(toGedDate(date, 'ru'), date).toBe('APR 1891')
    // Words and unclear text go out as they were written and come back the same (tests/dates-es-ca.test.ts).
    for (const date of ['8 марта 1890', '1890/03/08', '08/03/1890']) expect(toGedDate(date, 'ru'), date).toBe(`(${date})`)
  })
})
