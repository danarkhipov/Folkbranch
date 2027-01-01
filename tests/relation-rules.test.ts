// Impossible family links (lib/relation-rules.ts): one judgement for the server, the screens, the merge and imports.
// Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import { relationFor, type LinkWorld } from '../lib/graph/link-rules'
import type { Actor } from '../lib/ops/core'
import { linksOf, problemsOfNew, relationIndex, tooYoung, type NewLink } from '../lib/relation-rules'

const world = {
  persons: [
    { id: 'gran', sex: 'F', birthYear: 1900 }, { id: 'dad', sex: 'M', birthYear: 1925 }, { id: 'mum', sex: 'F', birthYear: 1927 },
    { id: 'step', sex: 'M', birthYear: 1920 }, { id: 'son', sex: 'M', birthYear: 1950 }, { id: 'daughter', sex: 'F', birthYear: 1952 },
    { id: 'stepdaughter', sex: 'F', birthYear: 1951 }, { id: 'child', sex: 'U', birthYear: 1930 }, { id: 'man', sex: 'M', birthYear: 1910 },
  ],
  parentChild: [
    { parentId: 'gran', childId: 'dad', kind: 'birth' },
    { parentId: 'dad', childId: 'son', kind: 'birth' }, { parentId: 'mum', childId: 'son', kind: 'birth' },
    { parentId: 'dad', childId: 'daughter', kind: 'birth' }, { parentId: 'step', childId: 'daughter', kind: 'step' },
    { parentId: 'step', childId: 'son', kind: 'step' }, { parentId: 'step', childId: 'stepdaughter', kind: 'birth' },
  ],
  unions: [],
}
const parent = (parentId: string, childId: string, kind: 'birth' | 'adopted' | 'step' = 'birth'): NewLink => ({ type: 'parent', parentId, childId, kind })
const union = (aId: string, bId: string): NewLink => ({ type: 'union', aId, bId })

const TABLE: [string, NewLink, string[]][] = [
  ['a father five years older than the child', parent('dad', 'child'), ['young-parent']],
  ['the same father by adoption', parent('dad', 'child', 'adopted'), []],
  ['a third birth parent', parent('man', 'son'), ['third-parent']],
  ['a second birth father', parent('man', 'daughter'), ['second-parent']],
  ['a birth mother beside a birth father and a stepfather', parent('mum', 'daughter'), []],
  ['a stepfather beside two birth parents', parent('man', 'son', 'step'), []],
  ['brother and sister', union('son', 'daughter'), ['sibling-union']],
  ['step-brother and step-sister', union('son', 'stepdaughter'), []],
  ['a parent and their child', union('mum', 'son'), ['parent-child-union']],
  ['two unrelated people', union('man', 'gran'), []],
]

describe('a new link', () => {
  it.each(TABLE)('%s', (_name, link, codes) => expect(problemsOfNew(world, [link]).map((p) => p.code)).toEqual(codes))
  it('a birth year typed later is judged against parents and children alike', () => {
    expect(tooYoung(world, 'son', 1930).map((p) => p.code)).toEqual(['young-parent', 'young-parent'])
    expect(tooYoung(world, 'dad', 1945).map((p) => p.code)).toEqual(['young-parent', 'young-parent'])
    expect(tooYoung(world, 'son', 1950)).toEqual([])
  })
  it('knows which way a relative is added', () => {
    expect(linksOf('mother', 'son', 'gran')).toEqual([parent('gran', 'son')])
    expect(linksOf('daughter', 'dad', 'child', 'mum')).toEqual([parent('dad', 'child'), parent('mum', 'child')])
    expect(relationIndex(world)(linksOf('spouse', 'son', 'daughter')[0]).map((p) => p.code)).toEqual(['sibling-union'])
  })
})

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const agent: Actor = { ...owner, assistant: true }
let people: typeof import('../lib/ops/people')
let db: typeof import('../lib/db')
beforeAll(async () => {
  people = await import('../lib/ops/people')
  db = await import('../lib/db')
})

let n = 0
const add = (givenName: string, birthDate = '', sex: 'M' | 'F' = 'M') => people.createPerson(owner, { givenName, surname: `Fenwick${++n}`, birthDate, sex, living: false }).id
const unions = (a: string, b: string) => db.getDb().select().from(db.schema.unions).all().filter((u) => [u.aId, u.bId].sort().join() === [a, b].sort().join()).length
const links = (childId: string) => db.getDb().select().from(db.schema.parentChild).all().filter((l) => l.childId === childId).length

describe('the server', () => {
  it('takes an impossible link from a person, who was warned, and refuses an agent, writing nothing', () => {
    const child = add('Bram', '1960'), father = add('Aldo', '1955')
    expect(() => people.linkPeople(agent, 'father', child, father)).toThrow(/too young to be the parent/)
    expect(links(child)).toBe(0)
    people.linkPeople(owner, 'father', child, father)
    expect(links(child)).toBe(1)
  })
  it('never drops a couple without a word', () => {
    const mum = add('Cora', '1900', 'F'), a = add('Dov', '1930'), b = add('Edda', '1932', 'F')
    people.linkPeople(owner, 'son', mum, a)
    people.linkPeople(owner, 'daughter', mum, b)
    expect(() => people.linkPeople(agent, 'spouse', a, b)).toThrow('siblings cannot be spouses')
    expect(() => people.createPerson(agent, { givenName: 'Twin', surname: 'Fenwick' }, { type: 'spouse', to: mum })).not.toThrow()
    people.linkPeople(owner, 'spouse', a, b)
    expect(unions(a, b)).toBe(1)
  })
  it('a second parent joins the parent of the same kind', () => {
    const child = add('Finn', '1950'), adoptive = add('Gus', '1920'), mum = add('Ines', '1922', 'F'), dad = add('Jon', '1921')
    people.linkPeople(owner, 'father', child, adoptive, null, { kind: 'adopted' })
    people.linkPeople(owner, 'mother', child, mum)
    people.linkPeople(owner, 'father', child, dad)
    expect([unions(mum, dad), unions(adoptive, dad)]).toEqual([1, 0])
  })
})

describe('a drag on the chart', () => {
  it('a step-parent does not stand in the way of the birth mother', () => {
    const w: LinkWorld = { parents: new Map([['c', ['dad', 'step']]]), birthParents: new Map([['c', ['dad']]]), spouses: new Map(), sexOf: (id) => (id === 'mum' ? 'F' : 'M'), rowOf: (id) => (id === 'c' ? 1 : 0), rootsBelow: false }
    expect(relationFor(w, { person: 'c' }, 'mum')).toMatchObject({ type: 'mother', to: 'c', other: 'mum' })
  })
})
