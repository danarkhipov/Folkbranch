import { describe, expect, it } from 'vitest'
import { findByName } from '../lib/name-match'

const p = (givenName: string, surname: string, patronymic = '', maidenName = '') => ({ givenName, surname, patronymic, maidenName, otherNames: '' })
const people = [p('Владимир', 'Белов', 'Степанович'), p('Агафья', 'Белова', 'Ивановна', 'Соколова'), p('Степан', 'Белов'), p('Anna', 'García')]
const names = (q: string) => findByName(people, q).map((x) => `${x.givenName} ${x.surname}`)

describe('finding a person by name while typing', () => {
  it('takes the words in any order, any case', () => {
    expect(names('белов вла')).toEqual(['Владимир Белов'])
    expect(names('ИВАНОВНА агафья')).toEqual(['Агафья Белова'])
  })
  it('matches the start of a word, then a part of it', () => {
    expect(names('Бел')).toHaveLength(3)
    expect(names('афь')).toEqual(['Агафья Белова'])
    expect(names('zzz')).toEqual([])
  })
  it('finds a name typed in the other alphabet and without accents', () => {
    expect(names('sokolova')).toEqual(['Агафья Белова'])
    expect(names('garcia')).toEqual(['Anna García'])
  })
  it('keeps everyone for an empty query, and puts a word that begins with it first', () => {
    expect(names('')).toHaveLength(4)
    expect(names('степан')[0]).toBe('Степан Белов')
  })
  it('puts the one whose own name it is before one found by a patronymic', () => {
    const given = [{ givenName: 'Агафья', patronymic: 'Ивановна', surname: 'Белова' }, { givenName: 'Иван', patronymic: 'Петрович', surname: 'Соколов' }].map((p) => ({ maidenName: '', otherNames: '', ...p }))
    expect(findByName(given, 'ива').map((p) => p.givenName)).toEqual(['Иван', 'Агафья'])
  })
})
