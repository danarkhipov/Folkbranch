// The search of the person picker (lib/person-search.ts): what a person types finds the one they mean.
import { describe, expect, it } from 'vitest'
import { matchPeople, personSearchText } from '../lib/person-search'
import type { Person } from '../lib/types'

const person = (p: Partial<Person>): Person => ({ id: 'x', givenName: '', surname: '', maidenName: '', patronymic: '', otherNames: '', sex: 'U', birthDate: '', birthYear: null, birthPlace: '', deathDate: '', deathYear: null, deathPlace: '', living: false, certainty: 'sure', avatarMediaId: null, avatarCrop: null, updatedAt: 0, tags: [], facts: [], ...p }) as Person
const people = [
  person({ id: 'vas', givenName: 'Василий', surname: 'Соколов', birthYear: 1858, deathDate: '1930-02-01' }),
  person({ id: 'ana', givenName: 'Алёна', surname: 'Соколова', maidenName: 'Белова', birthYear: 1921 }),
  person({ id: 'deda', givenName: 'Пётр', patronymic: 'Ильич', surname: 'Горин', otherNames: 'дед Петя' }),
].map((p) => ({ id: p.id, search: personSearchText(p) }))
const found = (query: string) => matchPeople(people, query).map((p) => p.id)

describe('the search of the person picker', () => {
  it('takes words in any order, of the given name, surname or maiden name', () => {
    expect(found('соколов васи')).toEqual(['vas'])
    expect(found('белова')).toEqual(['ana'])
    expect(found('Горин Ильич')).toEqual(['deda'])
    expect(found('петя')).toEqual(['deda'])
  })

  it('finds by the year of birth or of death, written as a number or in a date', () => {
    expect(found('1921')).toEqual(['ana'])
    expect(found('соколов 1930')).toEqual(['vas'])
  })

  it('reads е for ё, and finds nobody for words no one has', () => {
    expect(found('алена')).toEqual(['ana'])
    expect(found('петр')).toEqual(['deda'])
    expect(found('василий белова')).toEqual([])
  })

  it('shows everyone for an empty box', () => {
    expect(found('  ')).toEqual(['vas', 'ana', 'deda'])
  })
})

it('finds a Cyrillic name typed in Latin letters or in another case, as the page mentions do', () => {
  expect(matchPeople(people, 'Sokolova').map((p) => p.id)).toEqual(['ana'])
  expect(matchPeople(people, 'соколовой').map((p) => p.id)).toEqual(['vas', 'ana'])
})
