// "Wife of Ivan" in every language of the app: each language's words and name endings are read in an archive kept in it.
import { beforeAll, describe, expect, it } from 'vitest'
import { setSetting } from '../lib/ops/app-config'
import type { Actor } from '../lib/ops/core'
import { createPerson, linkPeople } from '../lib/ops/people'
import { searchPeople } from '../lib/ops/people-search'

// An invented family.
const owner: Actor = { userId: 'u-asking', name: 'Owner', role: 'owner', personId: null }
const ids: Record<string, string> = {}
const add = (key: string, givenName: string, surname: string, sex: 'M' | 'F') => { ids[key] = createPerson(owner, { givenName, surname, sex }).id }

beforeAll(() => {
  setSetting('language', 'en')
  add('jan', 'Jan', 'Kowalski', 'M')
  add('maria', 'Maria', 'Kowalska', 'F')
  add('piotr', 'Piotr', 'Kowalski', 'M')
  add('ivan', 'Іван', 'Коваленко', 'M')
  add('hanna', 'Ганна', 'Коваленко', 'F')
  add('fedir', 'Федір', 'Коваленко', 'M')
  add('ines', 'João', 'Silva', 'M')
  add('ana', 'Ana', 'Silva', 'F')
  add('avo', 'Pedro', 'Silva', 'M')
  add('ava', 'Rita', 'Silva', 'F')
  linkPeople(owner, 'spouse', ids.jan, ids.maria)
  linkPeople(owner, 'son', ids.jan, ids.piotr, ids.maria)
  linkPeople(owner, 'spouse', ids.ivan, ids.hanna)
  linkPeople(owner, 'son', ids.ivan, ids.fedir, ids.hanna)
  linkPeople(owner, 'spouse', ids.avo, ids.ava)
  linkPeople(owner, 'son', ids.avo, ids.ines, ids.ava)
  linkPeople(owner, 'daughter', ids.ines, ids.ana)
})

const who = (query: string) => searchPeople(owner, query).filter((r) => r.matches.some((m) => m.key === 'relation')).map((r) => Object.keys(ids).find((k) => ids[k] === r.personId))

const CASES: [string, string, string[]][] = [
  ['pl', 'żona Jana', ['maria']], ['pl', 'mąż Marii', ['jan']], ['pl', 'syn Jana Kowalskiego', ['piotr']], ['pl', 'ojciec Piotra', ['jan']], ['pl', 'matka Piotra', ['maria']],
  ['uk', 'дружина Івана', ['hanna']], ['uk', 'чоловік Ганни', ['ivan']], ['uk', 'батько Федора', ['ivan']], ['uk', 'мати Федора Коваленка', ['hanna']], ['uk', 'син Ганни', ['fedir']],
  ['de', 'Frau von Jan', ['maria']], ['de', 'die Frau des Jan', ['maria']], ['de', 'Jans Frau', ['maria']], ['de', 'Vater von Piotr', ['jan']],
  ['fr', 'la femme de Jan', ['maria']], ['fr', 'le père de Piotr', ['jan']], ['fr', 'la grand-mère d’Ana', ['ava']],
  ['it', 'la moglie di Jan', ['maria']], ['it', 'il padre di Piotr', ['jan']], ['it', 'nonno di Ana', ['avo']], ['it', 'nipote di Pedro', ['ana']],
  ['pt-BR', 'a esposa do Jan', ['maria']], ['pt-BR', 'o pai de João', ['avo']], ['pt-BR', 'avó da Ana', ['ava']], ['pt-BR', 'avô da Ana', ['avo']],
  ['es', 'la esposa de Jan', ['maria']], ['ca', "l'avi de l'Ana", ['avo']],
]

describe('"wife of Ivan" in the archive’s language', () => {
  it.each(CASES)('%s: %s', (lang, query, expected) => {
    setSetting('language', lang)
    expect(who(query).sort()).toEqual(expected)
  })

  it('reads a language only in an archive kept in it', () => {
    setSetting('language', 'en')
    for (const query of ['żona Jana', 'Frau von Jan', 'la moglie di Jan']) expect(who(query), query).toEqual([])
    expect(who('wife of Jan')).toEqual(['maria'])
  })
})
