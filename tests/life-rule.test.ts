// Whether someone is living (lib/life.ts): a new card, the text preview and the screens answer alike. Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import { isLiving, presumedLiving } from '../lib/life'
import { parseFamilyText, parsedToGraph } from '../lib/textformat'
import { lifeYearsShort, type Person } from '../lib/types'
import type { Actor } from '../lib/ops/core'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
let people: typeof import('../lib/ops/people')
beforeAll(async () => { people = await import('../lib/ops/people') })

const preview = (b: string) => parsedToGraph(parseFamilyText(`Ada Fen b: ${b}`)).persons[0].living
const created = (birthDate: string) => !!people.createPerson(owner, { givenName: 'Ada', surname: 'Fen', birthDate }).living

describe('a card with no death written', () => {
  it.each([['1850', false], ['1990', true], ['', true]] as const)('born %s: the preview and the import agree', (born, living) => expect([preview(born), created(born)]).toEqual([living, living]))
  it('an old age is counted from the year given', () => {
    expect([presumedLiving(1916, {}, 2026), presumedLiving(1915, {}, 2026), presumedLiving(1990, { dead: true })]).toEqual([true, false, false])
  })
})

describe('living and a date of death together', () => {
  it('the date wins, whichever is written second', () => {
    const p = people.createPerson(owner, { givenName: 'Bo', surname: 'Fen', birthDate: '1900', living: true })
    expect(!!people.updatePerson(owner, p.id, { deathDate: '1950', living: true }).living).toBe(false)
    expect(!!people.updatePerson(owner, p.id, { living: true }).living).toBe(false)
    expect(!!people.createPerson(owner, { givenName: 'Cy', surname: 'Fen', deathDate: '1950', living: true }).living).toBe(false)
  })
  it('clearing the date lets the switch be turned on again', () => {
    const p = people.createPerson(owner, { givenName: 'Dee', surname: 'Fen', deathDate: '1950' })
    expect(!!people.updatePerson(owner, p.id, { deathDate: '', living: true }).living).toBe(true)
  })
  it('a card an older version saved with both reads as dead, and is left as stored', () => {
    const old = { living: true, birthDate: '1900', birthYear: 1900, deathDate: '1950', deathYear: 1950 } as Person
    expect([isLiving(old), lifeYearsShort(old, '?', 'now')]).toEqual([false, '1900 – 1950'])
  })
})
