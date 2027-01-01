// A file read twice adds nobody, people known by one name included. Invented people only.
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { importGedcom, previewGedcom } from '../lib/ops/gedcom'
import * as people from '../lib/ops/people'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const person = (x: string, name: string, sex: string, more = '') => `0 @${x}@ INDI\n1 NAME ${name}\n1 SEX ${sex}${more}`
const fam = (x: string, husb: string, wife: string, children: string[]) => `0 @${x}@ FAM${husb ? `\n1 HUSB @${husb}@` : ''}${wife ? `\n1 WIFE @${wife}@` : ''}${children.map((c) => `\n1 CHIL @${c}@`).join('')}`
const file = (...parts: string[]) => `0 HEAD\n${parts.join('\n')}\n0 TRLR`
const count = () => getDb().select().from(schema.persons).all().length
const links = () => getDb().select().from(schema.parentChild).all().length

// Nobody here has a surname; two daughters are told apart only by their children.
const oneName = file(
  person('I1', 'Ahmet', 'M'), person('I2', 'Zeynep', 'F'), person('I3', 'Elif', 'F'), person('I4', 'Mehmet', 'M'), person('I5', 'Ayşe', 'F'),
  fam('F1', 'I1', 'I2', ['I3', 'I4']), fam('F2', 'I4', '', ['I5']),
)
// A surname on the parents only, and siblings whose parents the file does not name.
const mixed = file(
  person('I1', 'Пётр /Слияев/', 'M'), person('I2', 'Анна', 'F'), person('I3', 'Мария', 'F'), person('I4', 'Глеб /Безродный/', 'M'), person('I5', 'Яков /Безродный/', 'M'),
  fam('F1', 'I1', 'I2', ['I3']), fam('F2', '', '', ['I4', 'I5']),
)

describe('a file read twice', () => {
  it.each([['of single names', oneName], ['with some surnames and a family with no parents', mixed]])('%s adds nobody and no link', (_, text) => {
    importGedcom(owner, text, 'add')
    const before = [count(), links()]
    expect(previewGedcom(owner, text)).toMatchObject({ added: 0, newLinks: expect.any(Number) })
    importGedcom(owner, text, 'merge')
    expect([count(), links()]).toEqual(before)
  })

  it('still finds them after a card was added to', () => {
    importGedcom(owner, mixed, 'replace')
    const anna = getDb().select().from(schema.persons).all().find((p) => p.givenName === 'Анна')!
    people.updatePerson(owner, anna.id, { birthDate: '1881', birthPlace: 'Тверь' })
    const before = count()
    importGedcom(owner, mixed, 'merge')
    expect(count()).toBe(before)
  })

  it('does not list a source twice, though the card gave it a number of its own', () => {
    const text = file(person('I1', 'Vera /Sample/', 'F', '\n1 SOUR Invented register\n2 PAGE p. 4'))
    importGedcom(owner, text, 'replace')
    const card = getDb().select().from(schema.persons).all()[0]
    people.updatePerson(owner, card.id, { sources: JSON.parse(card.sources).map((x: object) => ({ ...x, id: 's1' })) })
    importGedcom(owner, text, 'merge')
    expect(JSON.parse(getDb().select().from(schema.persons).all()[0].sources)).toHaveLength(1)
  })

  it('never folds two people of one name who have no family and no exact date', () => {
    importGedcom(owner, file(person('I1', 'Anna', 'F')), 'replace')
    importGedcom(owner, file(person('I1', 'Anna', 'F')), 'merge')
    expect(count()).toBe(2)
  })
})
