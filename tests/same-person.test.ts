// Whether two cards are one person (lib/same-person.ts): the agent, the GEDCOM merge, the text import and the list of
// possible duplicates answer from one function, each asking for as much certainty as it needs. Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import { samePerson } from '../lib/same-person'
import { parseFamilyText, planFamilyText } from '../lib/textformat'
import type { Actor } from '../lib/ops/core'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const agent: Actor = { ...owner, assistant: true }
let people: typeof import('../lib/ops/people')
let defs: typeof import('../lib/ops/op-defs')
let match: typeof import('../lib/ops/gedcom-match')
let merge: typeof import('../lib/ops/merge-people')
beforeAll(async () => {
  people = await import('../lib/ops/people')
  defs = await import('../lib/ops/op-defs')
  match = await import('../lib/ops/gedcom-match')
  merge = await import('../lib/ops/merge-people')
})

interface Who { givenName: string; surname: string; birthDate?: string; patronymic?: string; maidenName?: string; sex?: 'M' | 'F' }
async function copies(had: Who, come: Who) {
  const id = people.createPerson(owner, { ...had, living: false }).id
  const agentStops = (() => { try { defs.checkNewPerson(agent, { person: { ...come } }); return false } catch { return true } })()
  const file = { xref: 'x', maidenName: '', patronymic: '', sex: 'U', birthDate: '', ...come }
  const gedcomMerges = match.matchPeople({ persons: [file], families: [] } as never).has('x')
  const plan = planFamilyText(parseFamilyText(`${come.givenName} ${come.surname}${come.birthDate ? ` b: ${come.birthDate}` : ''}`), people.getGraph(owner))
  const textLinks = !plan.creates.length
  const other = people.createPerson(owner, { ...come, living: false }).id
  const listed = (await merge.duplicateCandidates(owner)).some((d) => [d.a, d.b].sort().join() === [id, other].sort().join())
  for (const p of [id, other]) people.deletePerson(owner, p)
  return [agentStops, gedcomMerges, textLinks, listed]
}

// had, comes: the agent is stopped, a GEDCOM merge folds them, the text import folds them, listed as a possible duplicate
const TABLE: [string, Who, Who, boolean, boolean, boolean, boolean][] = [
  ['accents', { givenName: 'José', surname: 'García', birthDate: '1900' }, { givenName: 'Jose', surname: 'Garcia', birthDate: '1900' }, true, true, true, true],
  ['same year', { givenName: 'Ada', surname: 'Alder', birthDate: '1900' }, { givenName: 'Ada', surname: 'Alder', birthDate: '1900' }, true, true, true, true],
  ['two years apart', { givenName: 'Ada', surname: 'Birch', birthDate: '1900' }, { givenName: 'Ada', surname: 'Birch', birthDate: '1902' }, true, false, false, true],
  ['three years apart', { givenName: 'Ada', surname: 'Cedar', birthDate: '1900' }, { givenName: 'Ada', surname: 'Cedar', birthDate: '1903' }, true, false, false, true],
  ['five years apart', { givenName: 'Ada', surname: 'Elm', birthDate: '1900' }, { givenName: 'Ada', surname: 'Elm', birthDate: '1905' }, false, false, false, false],
  ['no year', { givenName: 'Ada', surname: 'Fir', birthDate: '1900' }, { givenName: 'Ada', surname: 'Fir' }, true, true, true, true],
  // The line of text names no patronymic, so it has nothing to contradict.
  ['another patronymic', { givenName: 'Ivan', surname: 'Hazel', birthDate: '1900', patronymic: 'Petrovich' }, { givenName: 'Ivan', surname: 'Hazel', birthDate: '1900', patronymic: 'Ilyich' }, false, false, true, false],
  ['maiden name', { givenName: 'Anna', surname: 'Ivy', maidenName: 'Larch', birthDate: '1900', sex: 'F' }, { givenName: 'Anna', surname: 'Larch', birthDate: '1900', sex: 'F' }, true, true, true, true],
  // A single name says little: nothing folds them, and only equal years put them on the list for a person.
  ['no surname on either side', { givenName: 'Anna', surname: '' }, { givenName: 'Anna', surname: '' }, true, false, false, false],
  ['no surname on either side, the same day', { givenName: 'Anna', surname: '', birthDate: '1900-05-06' }, { givenName: 'Anna', surname: '', birthDate: '1900-05-06' }, true, false, false, true],
  ['no surname, one patronymic', { givenName: 'Gudrun', surname: '', patronymic: 'Olafsdottir', birthDate: '1900' }, { givenName: 'Gudrun', surname: '', patronymic: 'Olafsdottir', birthDate: '1900' }, true, false, false, true],
]

describe('the same person', () => {
  it.each(TABLE)('%s', async (_name, had, come, ...answers) => expect(await copies(had, come)).toEqual(answers))
  it('a surname missing on one side is only a maybe, and two sexes are two people', () => {
    expect(samePerson({ givenName: 'Ada', surname: 'Fir' }, { givenName: 'Ada' })).toBe('maybe')
    expect(samePerson({ givenName: 'Ada', birthYear: 1900 }, { givenName: 'Ada', birthYear: 1900 })).toBe('maybe')
    expect(samePerson({ givenName: 'Sasha', surname: 'Fir', sex: 'M' }, { givenName: 'Sasha', surname: 'Fir', sex: 'F' })).toBeNull()
  })
})
