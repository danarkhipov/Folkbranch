// Relationship lines between two people: written, changed and removed through the history, taken back by undo, carried
// through deletes and merges, and kept from readers when sensitive or when they touch someone the reader cannot see.
// Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import type { OpError } from '../lib/op-error'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }

let people: typeof import('../lib/ops/people')
let ties: typeof import('../lib/ops/ties')
let core: typeof import('../lib/ops/core')
let settings: typeof import('../lib/ops/settings')
const id = { anna: '', boris: '', clara: '', lena: '' }

const lastHistory = () => settings.listHistory(owner, 1)[0]
const kindsBetween = (a: Actor, x: string, y: string) =>
  (people.getGraph(a).ties ?? []).filter((t) => [t.aId, t.bId].sort().join() === [x, y].sort().join()).map((t) => t.kind).sort()
const statusOf = (f: () => unknown) => {
  try { f() } catch (e) { return [(e as OpError).status, (e as Error).message] }
  return null
}
const dead = (givenName: string, birthDate: string) => people.createPerson(owner, { givenName, surname: 'Thornbury', birthDate, deathDate: '1960', living: false }).id

beforeAll(async () => {
  people = await import('../lib/ops/people')
  ties = await import('../lib/ops/ties')
  core = await import('../lib/ops/core')
  settings = await import('../lib/ops/settings')
  id.anna = dead('Anna', '1880')
  id.boris = dead('Boris', '1882')
  id.clara = dead('Clara', '1905')
  id.lena = people.createPerson(owner, { givenName: 'Lena', surname: 'Thornbury', birthDate: '1990' }).id
})

describe('writing a tie', () => {
  it('is kept with every field, and each change goes into the history', () => {
    const t = ties.addTie(editor, { aId: id.anna, bId: id.boris, kind: 'close', note: 'Wrote every week', from: '1900', to: '1940', source: 'Letters', certainty: 'documented' })
    expect(t).toMatchObject({ aId: id.anna, bId: id.boris, kind: 'close', direction: 'mutual', note: 'Wrote every week', from: '1900', to: '1940', source: 'Letters', certainty: 'documented' })
    expect(people.getGraph(owner).ties).toContainEqual(t)
    expect(lastHistory().summary).toMatch(/Anna Thornbury — Boris Thornbury/)
    const changed = ties.updateTie(editor, t.id, { to: '1945', certainty: '' })
    expect(changed.to).toBe('1945')
    expect(changed.certainty).toBeUndefined()
    expect(lastHistory().summary).toMatch(/1900–1945/)
    expect(ties.removeTie(editor, t.id)).toEqual({ id: t.id })
    expect(kindsBetween(owner, id.anna, id.boris)).toEqual([])
    // Taking back the removal brings the tie back as it was last.
    core.undo(owner, lastHistory().id, 'Undo')
    expect(people.getGraph(owner).ties?.find((x) => x.id === t.id)).toMatchObject({ to: '1945', note: 'Wrote every week' })
    ties.removeTie(editor, t.id)
  })
  it('turns B towards A round, makes a kind that is always mutual mutual, and one that runs one way forward', () => {
    const back = ties.addTie(editor, { aId: id.anna, bId: id.clara, kind: 'care', direction: 'backward' })
    expect(back).toMatchObject({ aId: id.clara, bId: id.anna, direction: 'forward' })
    expect(ties.addTie(editor, { aId: id.anna, bId: id.clara, kind: 'conflict', direction: 'forward' }).direction).toBe('mutual')
    expect(ties.addTie(editor, { aId: id.anna, bId: id.clara, kind: 'mentorship' }).direction).toBe('forward')
    for (const t of people.getGraph(owner).ties!.filter((x) => x.aId === id.clara || x.bId === id.clara)) ties.removeTie(owner, t.id)
  })
  it('refuses one person twice, a kind nobody knows, `other` without a note, a missing person and a reader', () => {
    expect(statusOf(() => ties.addTie(editor, { aId: id.anna, bId: id.anna, kind: 'close' }))).toEqual([400, 'a relationship needs two different people'])
    expect(statusOf(() => ties.addTie(editor, { aId: id.anna, bId: id.boris, kind: 'made-up' }))).toEqual([400, 'unknown relationship kind: made-up (ids are in list_tie_kinds)'])
    expect(statusOf(() => ties.addTie(editor, { aId: id.anna, bId: id.boris, kind: 'other', note: '  ' }))).toEqual([400, 'say in the note what the relationship was'])
    expect(statusOf(() => ties.addTie(editor, { aId: id.anna, bId: 'nobody', kind: 'close' }))).toEqual([404, 'person nobody not found'])
    expect(statusOf(() => ties.removeTie(editor, 'no-such-tie'))).toEqual([404, 'relationship no-such-tie not found'])
    expect(() => ties.addTie(reader, { aId: id.anna, bId: id.boris, kind: 'close' })).toThrow()
    const t = ties.addTie(editor, { aId: id.anna, bId: id.boris, kind: 'other', note: 'Godmother' })
    expect(statusOf(() => ties.updateTie(editor, t.id, { bId: id.anna }))).toEqual([400, 'a relationship needs two different people'])
    expect(statusOf(() => ties.updateTie(editor, t.id, { note: '' }))).toEqual([400, 'say in the note what the relationship was'])
    ties.removeTie(editor, t.id)
  })
})

describe('agents', () => {
  it('cannot choose who sees a relationship, through the tool or over REST with a token', async () => {
    const { OPS } = await import('../lib/ops/registry')
    const { TOOLS } = await import('../lib/ops/tools')
    const { dispatch } = await import('../lib/ops/proposals')
    const token: Actor = { ...editor, tokenId: 'tok-1' }
    const assistant: Actor = { ...editor, assistant: true }
    for (const a of [token, assistant]) await expect(dispatch(a, 'add_tie', { aId: id.anna, bId: id.boris, kind: 'conflict', visibility: 'readers' })).rejects.toThrow(/visibility/)
    const tool = TOOLS.find((t) => t.name === 'add_tie')!
    expect(tool.input.safeParse({ aId: id.anna, bId: id.boris, kind: 'conflict', visibility: 'readers' }).success).toBe(false)
    expect(() => OPS.add_tie.prepare!(editor, { aId: id.anna, bId: id.boris, kind: 'conflict', visibility: 'readers' })).not.toThrow()
  })
})

describe('undo', () => {
  it('takes back an added tie, whole or for one of its people', () => {
    ties.addTie(editor, { aId: id.anna, bId: id.boris, kind: 'rivalry' })
    core.undo(owner, lastHistory().id, 'Undo')
    expect(kindsBetween(owner, id.anna, id.boris)).toEqual([])
    ties.addTie(editor, { aId: id.anna, bId: id.boris, kind: 'rivalry' })
    core.undoPart(owner, lastHistory().id, id.boris, 'Undo')
    expect(kindsBetween(owner, id.anna, id.boris)).toEqual([])
  })
  it('brings back the ties of a deleted card with the card', () => {
    const gone = dead('Dmitri', '1910')
    ties.addTie(editor, { aId: gone, bId: id.clara, kind: 'friendship' })
    ties.addTie(editor, { aId: id.anna, bId: gone, kind: 'guardianship' })
    people.deletePerson(owner, gone)
    expect((people.getGraph(owner).ties ?? []).some((t) => t.aId === gone || t.bId === gone)).toBe(false)
    core.undo(owner, lastHistory().id, 'Undo')
    expect(kindsBetween(owner, gone, id.clara)).toEqual(['friendship'])
    expect(kindsBetween(owner, id.anna, gone)).toEqual(['guardianship'])
  })
})

describe('merging two cards', () => {
  it('moves the ties to the card kept, drops a tie between the two and unites the same tie twice', async () => {
    const { mergePeople } = await import('../lib/ops/merge-people')
    const keep = people.createPerson(owner, { givenName: 'Fyodor', surname: 'Marsh', birthDate: '1870', deathDate: '1930', living: false }).id
    const drop = people.createPerson(owner, { givenName: 'Fyodor', surname: 'Marsh', birthDate: '1870', deathDate: '1930', living: false }).id
    const other = dead('Galina', '1872')
    ties.addTie(editor, { aId: keep, bId: other, kind: 'close' })
    ties.addTie(editor, { aId: other, bId: drop, kind: 'close', source: 'Diary' })
    ties.addTie(editor, { aId: drop, bId: other, kind: 'distant', from: '1920' })
    ties.addTie(editor, { aId: keep, bId: drop, kind: 'conflict' })
    const at = (pid: string) => people.getPersonRow(pid).updatedAt
    mergePeople(owner, { keepId: keep, dropId: drop, seen: { keep: at(keep), drop: at(drop) } })
    const left = (people.getGraph(owner).ties ?? []).filter((t) => [t.aId, t.bId].some((x) => x === keep || x === drop))
    expect(left.every((t) => t.aId !== drop && t.bId !== drop && t.aId !== t.bId)).toBe(true)
    expect(left.map((t) => t.kind).sort()).toEqual(['close', 'distant'])
    expect(left.find((t) => t.kind === 'close')?.source).toBe('Diary')
  })
})

describe('what a reader sees', () => {
  let shownToReaders = ''
  beforeAll(() => {
    ties.addTie(owner, { aId: id.anna, bId: id.clara, kind: 'friendship' })
    ties.addTie(owner, { aId: id.anna, bId: id.clara, kind: 'cut-off' })
    shownToReaders = ties.addTie(owner, { aId: id.anna, bId: id.clara, kind: 'fused', visibility: 'readers' }).id
    ties.addTie(owner, { aId: id.anna, bId: id.clara, kind: 'partnership', visibility: 'editors' })
    ties.addTie(owner, { aId: id.anna, bId: id.lena, kind: 'mentorship' })
    ties.addTie(owner, { aId: id.boris, bId: id.clara, kind: 'distant' })
  })
  it('leaves out sensitive kinds and ties kept for editors, unless an editor showed one on purpose', () => {
    expect(kindsBetween(owner, id.anna, id.clara)).toEqual(['cut-off', 'friendship', 'fused', 'partnership'])
    expect(kindsBetween(editor, id.anna, id.clara)).toHaveLength(4)
    expect(kindsBetween(reader, id.anna, id.clara)).toEqual(['friendship', 'fused'])
    expect(people.getGraph(reader).ties?.some((t) => t.id === shownToReaders)).toBe(true)
  })
  it('leaves out a tie to a living person the reader cannot see, and shows it to that person', () => {
    expect(kindsBetween(reader, id.anna, id.lena)).toEqual([])
    expect(kindsBetween({ ...reader, personId: id.lena }, id.anna, id.lena)).toEqual(['mentorship'])
  })
  it('gives a view link only the ties inside its branch', () => {
    const guest: Actor = { userId: 'share:g', name: 'Guest', role: 'reader', personId: null, guest: { viewId: null, only: new Set([id.anna, id.clara]) } }
    const seen = people.getGraph(guest).ties ?? []
    expect(seen.map((t) => t.kind).sort()).toEqual(['friendship', 'fused'])
    expect(seen.every((t) => [id.anna, id.clara].includes(t.aId) && [id.anna, id.clara].includes(t.bId))).toBe(true)
  })
  it('lists the kinds without the sensitive ones for a reader, and a hidden catalogue kind as hidden', () => {
    expect(ties.listTieKinds(reader).some((k) => k.id === 'cut-off')).toBe(false)
    expect(ties.listTieKinds(owner).some((k) => k.id === 'cut-off')).toBe(true)
    expect(() => ties.setTieKindHidden(reader, 'rivalry', true)).toThrow()
    ties.setTieKindHidden(editor, 'rivalry', true)
    expect(ties.listTieKinds(owner).find((k) => k.id === 'rivalry')?.hidden).toBe(true)
    ties.setTieKindHidden(editor, 'rivalry', false)
    expect(ties.listTieKinds(owner).find((k) => k.id === 'rivalry')?.hidden).toBe(false)
  })
  it('names no sensitive kind in the history line a reader can read', () => {
    ties.addTie(owner, { aId: id.boris, bId: id.clara, kind: 'emotional-abuse' })
    const line = lastHistory().summary
    expect(line).toMatch(/Boris Thornbury — Clara Thornbury$/)
    expect(settings.listHistory(reader, 5).map((h) => h.summary).join('\n')).not.toMatch(/abuse|насили/i)
  })
})
