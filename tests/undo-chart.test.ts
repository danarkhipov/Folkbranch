// "I undid what I did on the chart and nothing happened." Every change a person can make to the chart is one history entry that
// the entry's id (the answer to the write says which) takes back exactly, and Redo brings back; a hand-moved card too.
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { OpError, undo, withHistoryScope, type Actor } from '../lib/ops/core'
import { mergePeople } from '../lib/ops/merge-people'
import * as people from '../lib/ops/people'
import * as ties from '../lib/ops/ties'
import * as views from '../lib/ops/views'
import { undoTarget } from '../components/undo-keys'
import { listHistory } from '../lib/ops/settings'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const other: Actor = { userId: 'x', name: 'Other', role: 'editor', personId: null }

/** What the chart is made of, without the clock: two equal snapshots are the same chart. */
const snapshot = () => {
  const db = getDb()
  const strip = (rows: unknown[]) => rows.map((r) => JSON.stringify(r, (k, v) => (k === 'updatedAt' || k === 'createdAt' ? undefined : v))).sort()
  return JSON.stringify({
    persons: strip(db.select().from(schema.persons).all()),
    parentChild: strip(db.select().from(schema.parentChild).all()),
    unions: strip(db.select().from(schema.unions).all()),
    ties: strip(db.select().from(schema.ties).all()),
    views: strip(db.select().from(schema.views).all()),
  })
}
/** Does one thing and says which history entry it made (null: it changed nothing). */
const did = async <T>(fn: () => T) => { const { historyId } = await withHistoryScope(fn); return historyId }
const nobody = (name: string, extra: Record<string, unknown> = {}) => people.createPerson(owner, { givenName: name, surname: 'Отмена', sex: 'M', living: false, ...extra })

/** The way every change is taken back, and brought back: through the entry that made it, then the entry that took it back. */
async function roundTrip(name: string, act: () => unknown) {
  const base = snapshot()
  const id = await did(act as () => unknown)
  expect(id, `${name}: the write says which entry it made`).toBeTruthy()
  const after = snapshot()
  expect(after, `${name}: it changed the chart`).not.toBe(base)
  const taken = await did(() => undo(owner, id!, 'Undo'))
  expect(snapshot(), `${name}: undo restores the chart exactly`).toBe(base)
  expect(taken, `${name}: the undo is an entry of its own`).toBeTruthy()
  expect(listHistory(owner).find((h) => h.id === id)?.undoneAt, `${name}: the history shows it taken back`).toBeTruthy()
  await did(() => undo(owner, taken!, 'Redo'))
  expect(snapshot(), `${name}: redo brings the change back`).toBe(after)
}

describe('every change to the chart is one entry that can be taken back and brought back', () => {
  const a = nobody('Аа'), b = nobody('Бб'), c = nobody('Вв')
  people.linkPeople(owner, 'father', b.id, a.id)

  it('adding a person', () => roundTrip('add person', () => nobody('Новый')))
  it('changing a field of a card', () => roundTrip('field', () => people.updatePerson(owner, a.id, { birthPlace: 'Пермь' })))
  it('changing a name', () => roundTrip('name', () => people.updatePerson(owner, a.id, { givenName: 'Иное' })))
  it('adding a genogram marker', () => roundTrip('marker', () => people.updatePerson(owner, c.id, { markers: [{ id: 'm1', kind: 'patriarch', from: '', to: '', note: '', certainty: 'family' } as never] })))
  it('adding a relative', () => { const son = nobody('Сын'); return roundTrip('relative', () => people.linkPeople(owner, 'son', c.id, son.id)) })
  it('removing a link', () => {
    const father = nobody('Отец'), kid = nobody('Дитя')
    people.linkPeople(owner, 'father', kid.id, father.id)
    const link = getDb().select().from(schema.parentChild).all().find((l) => l.childId === kid.id)!
    return roundTrip('remove link', () => people.removeRelation(owner, 'parent', link.id))
  })
  it('moving a link to another parent', () => {
    const father = nobody('Отец'), kid = nobody('Дитя')
    people.linkPeople(owner, 'father', kid.id, father.id)
    const link = getDb().select().from(schema.parentChild).all().find((l) => l.childId === kid.id)!
    return roundTrip('move link', () => people.moveRelation(owner, 'parent', link.id, 'parent', c.id))
  })
  it('deleting a person with their links', () => roundTrip('delete person', () => people.deletePerson(owner, b.id)))
  it('adding and removing a relationship line', async () => {
    let tie: { id: string } | undefined
    await roundTrip('add tie', () => { tie = ties.addTie(owner, { aId: a.id, bId: c.id, kind: 'conflict', direction: 'mutual' }) })
    tie = getDb().select().from(schema.ties).all()[0]
    await roundTrip('remove tie', () => ties.removeTie(owner, tie!.id))
  })
  it('merging two cards', () => {
    const keep = nobody('Один'), drop = nobody('Один')
    return roundTrip('merge', () => mergePeople(owner, { keepId: keep.id, dropId: drop.id, choose: {}, seen: { keep: people.getPersonRow(keep.id).updatedAt, drop: people.getPersonRow(drop.id).updatedAt } }))
  })
})

describe('a card moved by hand and the other ways of changing how the chart looks are history too', () => {
  const p = nobody('Пин'), q = nobody('Пан')

  it('a moved card goes back where it was, and comes back again', async () => {
    await roundTrip('pin', () => views.setPin(owner, views.MAIN_VIEW, { personId: p.id, x: 120 }))
  })
  it('putting every card back in place, saving a view and deleting it', async () => {
    views.setPin(owner, views.MAIN_VIEW, { personId: p.id, x: 5, quiet: true })
    await roundTrip('clear pins', () => views.clearPins(owner, views.MAIN_VIEW))
    let id = ''
    await roundTrip('save view', () => { id = views.createView(owner, { name: 'Моя ветка', scope: 'all', focusId: null, collapsed: [] }).id })
    await roundTrip('delete view', () => views.deleteView(owner, getDb().select().from(schema.views).all().find((v) => v.name === 'Моя ветка')!.id))
    expect(id).toBeTruthy()
  })
  it('each completed drag has its own undo, even on the same card', async () => {
    const base = snapshot()
    const first = await did(() => views.setPin(owner, views.MAIN_VIEW, { personId: q.id, x: 10 }))
    const middle = snapshot()
    const again = await did(() => views.setPin(owner, views.MAIN_VIEW, { personId: q.id, x: 20 }))
    expect(again).not.toBe(first)
    await did(() => undo(owner, again!, 'Undo'))
    expect(snapshot()).toBe(middle)
    await did(() => undo(owner, first!, 'Undo'))
    expect(snapshot()).toBe(base)
    const second = await did(() => views.setPin(owner, views.MAIN_VIEW, { personId: p.id, x: 300 }))
    expect(second).not.toBe(first)
  })
  it('a card placed as part of adding a person is not a step of its own', async () => {
    const before = listHistory(owner).length
    expect(await did(() => views.setPin(owner, views.MAIN_VIEW, { personId: q.id, x: 77, quiet: true }))).toBeNull()
    expect(listHistory(owner).length).toBe(before)
  })
  it('moving a card to where it already is changes nothing and offers nothing to undo', async () => {
    views.setPin(owner, views.MAIN_VIEW, { personId: q.id, x: 41, quiet: true })
    expect(await did(() => views.setPin(owner, views.MAIN_VIEW, { personId: q.id, x: 41 }))).toBeNull()
  })
})

describe('what Ctrl+Z takes back is what was just done', () => {
  it('typing on in one field is one step; the next field of the same card is another', async () => {
    const x = nobody('Поля')
    const one = await did(() => people.updatePerson(owner, x.id, { birthPlace: 'О' }))
    expect(await did(() => people.updatePerson(owner, x.id, { birthPlace: 'Ом' }))).toBe(one)
    const two = await did(() => people.updatePerson(owner, x.id, { deathPlace: 'Т' }))
    expect(two).not.toBe(one)
    const three = await did(() => people.updatePerson(owner, x.id, { deathDate: '1990' }))
    expect(three).not.toBe(two)
    await did(() => undo(owner, three!, 'Undo'))
    await did(() => undo(owner, two!, 'Undo'))
    expect([people.getPersonRow(x.id).birthPlace, people.getPersonRow(x.id).deathPlace, people.getPersonRow(x.id).deathDate]).toEqual(['Ом', '', ''])
    await did(() => undo(owner, one!, 'Undo'))
    expect(people.getPersonRow(x.id).birthPlace).toBe('')
  })
})

describe('Ctrl+Z and Ctrl+Shift+Z over a real history', () => {
  /** What the keys do: the same choice the page makes, from the history the server lists for this person. */
  const press = async (redo: boolean) => {
    const entry = undoTarget(listHistory(owner).filter((h) => h.userId === owner.userId), redo)
    if (!entry) return false
    await did(() => undo(owner, entry.id, 'Undo'))
    return true
  }
  it('three undos are three redos, and a Ctrl+Z after them goes on back instead of back and forth', async () => {
    const x = nobody('Ряд')
    const put = async (patch: Record<string, string>) => { await did(() => people.updatePerson(owner, x.id, patch)) }
    await put({ birthPlace: 'Один' }); await put({ deathPlace: 'Два' }); await put({ deathDate: '1999' })
    const state = () => { const r = people.getPersonRow(x.id); return [r.birthPlace, r.deathPlace, r.deathDate].map((v) => (v ? 1 : 0)).join('') }
    expect(state()).toBe('111')
    for (const want of ['110', '100', '000']) { await press(false); expect(state()).toBe(want) }
    for (const want of ['100', '110', '111']) { await press(true); expect(state()).toBe(want) }
    expect(await press(true)).toBe(false)
    // Back and forth: undo, redo, undo, undo goes to the change before, not to the one just taken back.
    await press(false); await press(true); await press(false); expect(state()).toBe('110')
    await press(false); expect(state()).toBe('100')
    // A new change ends what could be redone.
    await put({ deathDate: '2001' })
    expect(await press(true)).toBe(false)
    await press(false); expect(state()).toBe('100')
  })
})

describe('the entry a write made is the one that is taken back, whatever else happens', () => {
  it('changes in a row come back in reverse order, and an older one waits for the newer', async () => {
    const x = nobody('Стек')
    const base = 0
    const one = await did(() => people.updatePerson(owner, x.id, { birthPlace: 'Омск' }))
    const two = await did(() => people.updatePerson(other, x.id, { birthPlace: 'Тверь' }))
    // The older change cannot be taken back under a newer one on the same field…
    await expect(did(() => undo(owner, one!, 'Undo'))).rejects.toMatchObject({ status: 409 })
    // …and nothing was half done.
    expect(people.getPersonRow(x.id).birthPlace).toBe('Тверь')
    await did(() => undo(other, two!, 'Undo'))
    await did(() => undo(owner, one!, 'Undo'))
    expect(people.getPersonRow(x.id).birthPlace).toBeFalsy()
    void base
  })
  it('a second press on the same entry is refused as already undone, not done twice', async () => {
    const x = nobody('Дважды')
    const id = await did(() => people.updatePerson(owner, x.id, { birthPlace: 'Омск' }))
    await did(() => undo(owner, id!, 'Undo'))
    try { await did(() => undo(owner, id!, 'Undo')); expect.unreachable() } catch (e) {
      expect(e).toBeInstanceOf(OpError)
      expect((e as OpError).status).toBe(409)
      expect((e as OpError).message).toMatch(/already undone/)
    }
  })
  it('a write that changed nothing has no entry: its notice offers no Undo that would take back something else', async () => {
    const x = nobody('Тот же', { birthPlace: 'Омск' })
    const earlier = await did(() => people.updatePerson(owner, x.id, { givenName: 'Тот же!' }))
    expect(earlier).toBeTruthy()
    expect(await did(() => people.updatePerson(owner, x.id, { givenName: 'Тот же!' }))).toBeNull()
  })
})
