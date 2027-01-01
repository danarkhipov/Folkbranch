// An ordinary edit that would take something away is met as that deletion, whichever way it comes in: a token's call over REST or
// through a tool waits for a person, the assistant asks by name, and the same call that takes nothing away stays an edit.
import { MockLanguageModelV4 } from 'ai/test'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assistantActor, buildAgent } from '../lib/agent/agent'
import { decide, ruleOf } from '../lib/access/policy'
import { getDb, schema } from '../lib/db'
import { entryVersion, putEntry } from '../lib/ops/chronicle'
import type { Actor } from '../lib/ops/core'
import { createPage } from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { savePlace } from '../lib/ops/places'
import { acceptProposal, dispatch, listProposals, rejectProposal } from '../lib/ops/proposals'
import { OPS } from '../lib/ops/registry'
import { setSetting } from '../lib/ops/settings'
import { addTie } from '../lib/ops/ties'
import { TOOLS } from '../lib/ops/tools'
import { createView, setPin } from '../lib/ops/views'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
/** A program whose edits apply at once, not trusted with deleting. */
const token: Actor = { userId: 'token:t', name: 'Program', role: 'editor', personId: null, tokenId: 't' }
const trusted: Actor = { ...token, trustBulk: true }

const id = { card: '', mother: '', father: '', other: '', page: '', place: '', view: '', bare: '', tie: '', link: '', pinned: '' }
const text = (words: string) => [{ type: 'paragraph', content: [{ type: 'text', text: words }] }]
const FACTS = [{ id: 'f1', kind: 'Work', date: '1920', place: '', note: 'a smith' }, { id: 'f2', kind: 'Baptism', date: '1900', place: '', note: '', people: [{ personId: null, name: 'Aunt Vera', role: 'Godmother' }], fields: { Church: 'St Nicholas' } }, { kind: 'Move', date: '1930', place: '', note: 'no id' }]
const ENTRY = { from: '1900', title: { en: 'Harvest', ru: 'Урожай' }, body: { en: 'A good year' } }
const entry = (over: object = {}) => ({ ...ENTRY, people: [{ personId: id.card, text: { en: 'was there' } }], shape: { kind: 'places', places: [{ place: id.place }] }, ...over })

beforeAll(() => {
  const person = (givenName: string, more: object = {}) => people.createPerson(owner, { givenName, surname: 'Oakley', deathDate: '1990', ...more } as never).id
  Object.assign(id, { card: person('Card', { birthDate: '1900', facts: FACTS, tags: ['smiths', 'front line'], sources: [{ id: 's1', title: 'Register', ref: '', page: '', url: '' }], claims: [{ id: 'c1', field: 'birthDate', value: '1900', sourceId: null, status: 'accepted', reason: '', at: 1 }] }), mother: person('Mother', { sex: 'F', birthDate: '1870' }), father: person('Father', { sex: 'M', birthDate: '1870' }), other: person('Other', { sex: 'F', birthDate: '1871' }), bare: person('Bare') })
  people.linkPeople(owner, 'mother', id.card, id.mother)
  id.link = people.getGraph(owner).parentChild[0].id
  id.page = createPage(owner, { personId: id.card, title: 'Life', content: text('He kept the forge by the river for forty years, as his father had.') }).id
  id.place = savePlace(owner, null, { name: 'Oakton', otherNames: [{ name: 'Old Oakton' }, { name: 'Upper Oakton' }] }).id
  putEntry(owner, 'harvest', entry(), null)
  id.view = createView(owner, { name: 'V', scope: 'all', focusId: null, collapsed: [] }).id
  id.pinned = createView(owner, { name: 'P', scope: 'all', focusId: null, collapsed: [] }).id
  setPin(owner, id.pinned, { personId: id.card, x: 5 })
  id.tie = addTie(owner, { aId: id.card, bId: id.father, kind: 'close' }).id
})
beforeEach(() => setSetting('language', 'en'))

type Call = [what: string, op: string, args: () => object, names?: string]
const patch = (p: object, more: object = {}) => ({ id: id.card, patch: p, ...more })
const put = (over: object) => ({ key: 'harvest', seen: entryVersion('harvest')!, entry: entry(over) })
const TAKES: Call[] = [
  ['facts emptied', 'update_person', () => patch({ facts: [] }), 'Work 1920'],
  ['one fact left out', 'update_person', () => patch({ facts: [FACTS[0], FACTS[2]] }), 'Baptism 1900'],
  ['a fact without an id left out', 'update_person', () => patch({ facts: FACTS.slice(0, 2) }), 'Move 1930'],
  ['a fact with every word taken out', 'update_person', () => patch({ facts: [{ id: 'f1', kind: '', date: '', place: '', note: '' }, FACTS[1], FACTS[2]] }), 'Work 1920'],
  ['a fact sent back without who was there', 'update_person', () => patch({ facts: [FACTS[0], { ...FACTS[1], people: undefined }, FACTS[2]] }), 'Aunt Vera'],
  ['a label left out', 'update_person', () => patch({ tags: ['smiths'] }), 'front line'],
  ['a version lost with a cleared value', 'update_person', () => patch({ birthDate: '' }), '1900'],
  ['a fact left out by a copy read earlier', 'update_person', () => patch({ facts: [FACTS[0]] }, { seen: { facts: FACTS.slice(0, 2) } }), 'Baptism 1900'],
  ['a participant left out', 'update_fact', () => ({ personId: id.card, factId: 'f2', patch: { people: [] } }), 'Aunt Vera'],
  ['a field of the kind left out', 'update_fact', () => ({ personId: id.card, factId: 'f2', patch: { fields: {} } }), 'St Nicholas'],
  ['a parent dropped', 'set_parents', () => ({ childId: id.card, parentIds: [id.father] }), 'Mother Oakley'],
  ['a link moved to someone else', 'move_relation', () => ({ type: 'parent', id: id.link, end: 'parent', to: id.other }), 'Mother Oakley'],
  ['a line drawn between other people', 'update_tie', () => ({ id: id.tie, aId: id.other }), 'Father Oakley'],
  ['a page emptied', 'update_page', () => ({ id: id.page, content: [], intentional: true }), 'the forge by the river'],
  ['a page left with a word', 'update_page', () => ({ id: id.page, markdown: 'He' }), 'the forge by the river'],
  ['another name of a place left out', 'update_place', () => ({ id: id.place, patch: { otherNames: [{ name: 'Old Oakton' }] } }), 'Upper Oakton'],
  ['a language left out of an entry', 'chronicle_put', () => put({ title: { en: 'Harvest' } }), 'Урожай'],
  ['a relative left out of an entry', 'chronicle_put', () => put({ people: [] }), 'was there'],
  ['the shape left out of an entry', 'chronicle_put', () => put({ shape: null })],
  ['cards placed by hand forgotten', 'reset_card_positions', () => ({ viewId: id.pinned }), 'Card Oakley'],
]
const KEEPS: Call[] = [
  ['a fact changed and one added', 'update_person', () => patch({ facts: [{ ...FACTS[0], note: 'a master smith' }, FACTS[1], FACTS[2], { kind: 'War', date: '1914', place: '', note: '' }] })],
  ['facts in another order', 'update_person', () => patch({ facts: [FACTS[2], FACTS[1], FACTS[0]] })],
  ['a label added', 'update_person', () => patch({ tags: ['front line', 'smiths', 'new'] })],
  ['a value with a version corrected', 'update_person', () => patch({ birthDate: '1901' })],
  ['a plain field cleared', 'update_person', () => patch({ surname: '' })],
  ['nothing left out of what stands, whatever was seen', 'update_person', () => patch({ facts: [FACTS[0]] }, { seen: { facts: [FACTS[0]] } })],
  ['a note of a fact cleared', 'update_fact', () => ({ personId: id.card, factId: 'f1', patch: { note: '' } })],
  ['a parent added', 'set_parents', () => ({ childId: id.card, parentIds: [id.mother, id.father] })],
  ['a line turned round', 'update_tie', () => ({ id: id.tie, aId: id.father, bId: id.card, note: 'x' })],
  ['a page written further', 'update_page', () => ({ id: id.page, markdown: 'He kept the forge by the river for forty years, and then his son did.' })],
  ['a place renamed, its old name kept', 'update_place', () => ({ id: id.place, patch: { name: 'Upper Oakton', otherNames: [{ name: 'Old Oakton' }] } })],
  ['an entry corrected', 'chronicle_put', () => put({ title: { en: 'A harvest', ru: 'Урожай' } })],
  ['no cards placed by hand', 'reset_card_positions', () => ({ viewId: id.view })],
]

/** Runs a call and takes back what it did. */
async function tried<T>(fn: () => Promise<T>) {
  const sqlite = getDb().$client
  sqlite.exec('BEGIN')
  try { return await fn() } finally { sqlite.exec('ROLLBACK') }
}
const waits = async (who: Actor, op: string, args: object, how: 'rest' | 'tool') => tried(async () => {
  const out = await (how === 'rest' ? dispatch(who, op, args) : TOOLS.find((t) => t.name === op)!.run(who, args)) as { status?: string } | undefined
  const said = out?.status === 'pending_review' ? listProposals(owner)[0].ops.map((o) => [o.text, ...(o.details ?? [])].join(' ')).join(' ') : null
  return said
})
const asked = async (op: string, args: object) => {
  const deleting = new Set<string>()
  const agent = buildAgent(owner, { model: new MockLanguageModelV4(), trustWrites: true, deleting }) as unknown as { settings: { toolApproval: (x: object) => unknown } }
  const a = await agent.settings.toolApproval({ toolCall: { toolCallId: 'c1', toolName: op, input: args } }) as string | { type: string; reason: string }
  return { reason: typeof a === 'string' ? null : a.reason, deleting: deleting.has('c1') }
}

describe('an edit that takes something away', () => {
  it.each(TAKES)('%s: %s waits, or is asked about by name', async (_, op, args, names) => {
    for (const how of ['rest', 'tool'] as const) {
      const said = await waits(token, op, args(), how)
      expect(said, how).not.toBeNull()
      if (names) expect(said).toContain(names)
      expect(await waits(trusted, op, args(), how), `trusted, ${how}`).toBeNull()
    }
    const { reason, deleting } = await asked(op, args())
    expect(reason).not.toBeNull()
    if (names) expect(reason).toContain(names)
    // “And the next edits too” on another card does not answer this one.
    expect(deleting || ruleOf(OPS[op].access).risk === 'danger').toBe(true)
  })
  it.each(KEEPS)('%s: %s stays an ordinary edit', async (_, op, args) => {
    for (const how of ['rest', 'tool'] as const) expect(await waits(token, op, args(), how), how).toBeNull()
    expect(await asked(op, args())).toEqual({ reason: null, deleting: false })
  })
  it('a person accepts it and it is done, facts and all', async () => {
    await tried(async () => {
      await dispatch(token, 'update_person', patch({ facts: [FACTS[0]] }))
      expect(JSON.parse(people.getPersonRow(id.card).facts)).toHaveLength(3)
      acceptProposal(owner, listProposals(owner)[0].id)
      expect(JSON.parse(people.getPersonRow(id.card).facts)).toHaveLength(1)
    })
  })
  it('a person’s own edit asks nobody', async () => {
    for (const [, op, args] of TAKES) expect(await waits(owner, op, args(), 'rest'), op).toBeNull()
  })
  it('an id from an accepted draft is looked up before it is judged', async () => {
    await tried(async () => {
      getDb().insert(schema.proposals).values({ id: 'p1', authorId: 't', authorKind: 'token', authorName: 'x', status: 'applied', createdAt: 1, idMap: JSON.stringify({ tmp_abcdefghij: id.card }) }).run()
      expect(await dispatch(token, 'update_person', { id: 'tmp_abcdefghij', patch: { facts: [] } })).toMatchObject({ status: 'pending_review' })
    })
  })
})

describe('an agent sends over REST what its tools offer, and nothing else', () => {
  it.each(['sources', 'claims', 'markers', 'keepPrivate', 'noChildren', 'neverMarried', 'birthPlaceId', 'deathPlaceId'])('%s of a card is not among it', async (field) => {
    const value = ['sources', 'claims', 'markers'].includes(field) ? [] : /Id$/.test(field) ? null : true
    for (const who of [token, trusted, assistantActor(owner)]) {
      await expect(dispatch(who, 'update_person', patch({ [field]: value })), field).rejects.toThrow(field)
      await expect(dispatch(who, 'create_person', { person: { givenName: 'N', [field]: value } }), field).rejects.toThrow(field)
    }
    await tried(() => dispatch(owner, 'update_person', patch({ [field]: value })))
  })
  it('a change that says what was seen is still refused when someone else was there first', async () => {
    await expect(dispatch(token, 'update_person', patch({ otherNames: 'x' }, { seen: { otherNames: 'something else' } }))).rejects.toMatchObject({ status: 409 })
  })
})

describe('a program’s undo is no way round', () => {
  const last = (who: Actor) => getDb().select().from(schema.history).all().filter((h) => h.tokenId === (who.tokenId ?? null)).at(-1)!.id
  const undoIt = (op = 'undo', more: object = {}) => dispatch(token, op, { historyId: last(token), ...more }) as Promise<{ status?: string } | undefined>
  const accept = () => acceptProposal(owner, listProposals(owner)[0].id)
  const there = () => ({ card: !!getDb().select().from(schema.persons).all().find((p) => p.id === id.card), facts: JSON.parse(getDb().select().from(schema.persons).all().find((p) => p.id === id.card)?.facts ?? '[]').length, mother: people.getGraph(owner).parentChild.some((l) => l.parentId === id.mother), account: getDb().select().from(schema.user).all().find((u) => u.id === 'linked')?.personId ?? null })

  it.each<[string, string, () => object]>([
    ['a card with an account linked to it', 'delete_person', () => ({ id: id.card })],
    ['a fact', 'remove_fact', () => ({ personId: id.card, factId: 'f1' })],
    ['a parent dropped', 'set_parents', () => ({ childId: id.card, parentIds: [id.father] })],
    ['a link', 'remove_relation', () => ({ type: 'parent', id: id.link })],
  ])('taking back its own undo of a deletion deletes again, and waits: %s', async (_, op, args) => {
    await tried(async () => {
      getDb().insert(schema.user).values({ id: 'linked', name: 'Linked', email: 'linked@example.org', emailVerified: false, role: 'reader', personId: id.card, createdAt: new Date(), updatedAt: new Date() } as never).run()
      const whole = there()
      await dispatch(token, op, args())
      accept()
      const gone = there()
      expect(gone).not.toEqual(whole)
      // Bringing back what it deleted is at once, the account's card and all.
      expect((await undoIt())?.status).toBeUndefined()
      expect(there()).toEqual(whole)
      expect(await undoIt()).toMatchObject({ status: 'pending_review' })
      expect(await undoIt('undo_person', { personId: id.card })).toMatchObject({ status: 'pending_review' })
      expect(there()).toEqual(whole)
      await rejectProposal(owner, listProposals(owner)[0].id)
      await undoIt()
      accept()
      expect(there()).toEqual(gone)
    })
  })

  it('what it added goes at once while it is only its own, and waits once others have added to it', async () => {
    const add = async () => (await dispatch(token, 'create_person', { person: { givenName: 'Fresh', surname: 'Oakley', deathDate: '1950' }, notDuplicate: true }) as { id: string }).id
    await tried(async () => {
      await add()
      expect((await undoIt())?.status).toBeUndefined()
      for (const byOther of [(p: string) => { people.updatePerson(owner, p, { otherNames: 'Written by a relative' }) }, (p: string) => { people.linkPeople(owner, 'father', p, id.father) }, (p: string) => { createPage(owner, { personId: p, title: 'A life' }) }]) {
        const p = await add()
        byOther(p)
        expect(await undoIt()).toMatchObject({ status: 'pending_review' })
        expect(people.getPersonRow(p).givenName).toBe('Fresh')
      }
    })
  })
})

it('an operation that can take something away is an ordinary edit otherwise', () => {
  const both = Object.entries(OPS).filter(([n, d]) => d.takes && !n.startsWith('undo'))
  expect(both.map(([n]) => n).sort()).toEqual([...new Set(TAKES.map(([, op]) => op).filter((op) => op !== 'move_relation'))].sort())
  for (const [name, d] of both) expect([ruleOf(d.access).risk, decide(token, d.access)], name).toEqual(['write', 'allow'])
})
