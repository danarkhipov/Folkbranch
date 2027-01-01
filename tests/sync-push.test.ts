// The server side of the outbox: each change applied once through the usual operation, answered from its receipt when it
// comes again, temporary ids, order per record, last writer wins for a card's single field, and who may send.
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { undo, withTransactionHook } from '../lib/ops/core'
import * as people from '../lib/ops/people'
import { listHistory } from '../lib/ops/settings'
import { push } from '../lib/sync-server/push'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const anna: Actor = { userId: 'anna', name: 'Anna', role: 'editor', personId: null }
const boris: Actor = { userId: 'boris', name: 'Boris', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
let n = 0
const mid = () => `m-${Date.now().toString(36)}-${++n}-abcdef`
const row = (id: string) => getDb().select().from(schema.persons).where(eq(schema.persons.id, id)).get()!
const card = () => people.createPerson(owner, { givenName: `Сync${++n}`, surname: 'Тестов' })
const update = (personId: string, patch: Record<string, unknown>, seen?: Record<string, unknown>, id = mid()) => ({ id, entity: 'person', op: 'update', key: `person:${personId}`, payload: { id: personId, patch, ...(seen ? { seen } : {}) } })

describe('a batch of changes from a page', () => {
  it('protects a newer union end date and blocks a dependent edit, while saving an unrelated contact field', async () => {
    const a = card(), b = card()
    people.linkPeople(owner, 'spouse', a.id, b.id, undefined, { endKind: 'divorced', endDate: '1999' })
    const u = people.getGraph(owner).unions.find(x => x.aId === a.id || x.bId === a.id)!
    const edit = { id: mid(), entity: 'relation', op: 'update', key: 'union:' + u.id, payload: { id: u.id, type: 'union', endKind: '', endDate: '', seen: { endKind: 'divorced', endDate: '1998' } } }
    const contact = { id: mid(), entity: 'contact', op: 'update', key: 'contact:' + a.id, payload: { id: a.id, patch: { phone: 'offline-contact-555-0109' }, seen: { phone: '' } } }
    const { results } = await push(anna, { clientId: 'c', mutations: [edit, { ...edit, id: mid() }, contact] })
    expect(results.map(r => r.status)).toEqual(['conflict', 'blocked', 'applied'])
    expect(people.getGraph(owner).unions.find(x => x.id === u.id)?.endDate).toBe('1999')
    expect(JSON.stringify(results)).not.toContain('offline-contact-555-0109')
    const { getContacts } = await import('../lib/ops/contacts')
    expect(getContacts(owner, a.id).phone).toBe('offline-contact-555-0109')
    const stale = { ...contact, id: mid(), payload: { ...contact.payload, patch: { phone: '222' } } }
    expect((await push(reader, { clientId: 'c', mutations: [stale] })).results[0].httpStatus).toBe(403)
    expect((await push(owner, { clientId: 'c', mutations: [stale] })).results[0].status).toBe('conflict')
    expect(getContacts(owner, a.id).phone).toBe('offline-contact-555-0109')
  })

  it('applies each through the usual operation, with its history entry', async () => {
    const p = card()
    const before = listHistory(owner).length
    const { results } = await push(anna, { clientId: 'c1', mutations: [update(p.id, { otherNames: 'Плотник' }, { otherNames: '' })] })
    expect(results[0]).toMatchObject({ status: 'applied' })
    expect(row(p.id).otherNames).toBe('Плотник')
    expect(listHistory(owner).length).toBe(before + 1)
    expect(results[0].historyId).toBeTruthy()
  })

  it('the same change sent again is answered from its receipt and not made twice', async () => {
    const p = card()
    const m = { id: mid(), entity: 'tie', op: 'add', key: `tie:${p.id}`, payload: { aId: p.id, bId: card().id, kind: 'close' } }
    const first = await push(anna, { clientId: 'c1', mutations: [m] })
    const again = await push(anna, { clientId: 'c1', mutations: [m] })
    expect(first.results[0].status).toBe('applied')
    expect(again.results[0].status).toBe('duplicate')
    expect((again.results[0].result as { id: string }).id).toBe((first.results[0].result as { id: string }).id)
    expect(getDb().select().from(schema.ties).where(eq(schema.ties.aId, p.id)).all()).toHaveLength(1)
  })

  it('another account cannot replay or read a change by its id', async () => {
    const p = card()
    const m = update(p.id, { otherNames: 'Кузнец' }, { otherNames: '' })
    await push(anna, { clientId: 'c1', mutations: [m] })
    const { results } = await push(boris, { clientId: 'c2', mutations: [m] })
    expect(results[0]).toMatchObject({ status: 'rejected', httpStatus: 409 })
    expect(results[0].result).toBeUndefined()
  })

  it('a record made under a temporary id is found by it in the same batch and in later ones', async () => {
    const a = card(), b = card()
    const add = { id: mid(), entity: 'tie', op: 'add', key: 'tie:tmp_newtie01', tempId: 'tmp_newtie01', payload: { aId: a.id, bId: b.id, kind: 'close' } }
    const change = { id: mid(), entity: 'tie', op: 'update', key: 'tie:tmp_newtie01', payload: { id: 'tmp_newtie01', note: 'с детства' } }
    const one = await push(anna, { clientId: 'c1', mutations: [add, change] })
    expect(one.results.map((r) => r.status)).toEqual(['applied', 'applied'])
    const realId = one.results[0].realId!
    expect(realId).toMatch(/^(?!tmp_)[A-Za-z0-9_-]{12}$/)
    expect(getDb().select().from(schema.ties).where(eq(schema.ties.id, realId)).get()?.note).toBe('с детства')
    const later = { id: mid(), entity: 'tie', op: 'update', key: 'tie:tmp_newtie01', payload: { id: 'tmp_newtie01', note: 'с юности' } }
    expect((await push(anna, { clientId: 'c1', mutations: [later] })).results[0].status).toBe('applied')
    expect(getDb().select().from(schema.ties).where(eq(schema.ties.id, realId)).get()!.note).toBe('с юности')
  })

  it('after a refusal, later changes to the same record wait; others go on', async () => {
    const p = card(), q = card()
    const bad = { id: mid(), entity: 'tie', op: 'update', key: 'tie:nope', payload: { id: 'nope-nope', note: 'x' } }
    const after = { id: mid(), entity: 'tie', op: 'remove', key: 'tie:nope', payload: { id: 'nope-nope' } }
    const other = update(q.id, { otherNames: 'Учитель' }, { otherNames: '' })
    const { results } = await push(anna, { clientId: 'c1', mutations: [bad, after, other] })
    expect(results.map((r) => r.status)).toEqual(['rejected', 'blocked', 'applied'])
    expect(results[0].httpStatus).toBe(404)
    expect(row(p.id).otherNames).toBe('')
  })

  it('two people editing different fields of one card both keep their edit', async () => {
    const p = card()
    const seen = { otherNames: '', birthPlace: '' }
    await push(anna, { clientId: 'a', mutations: [update(p.id, { otherNames: 'Мельник' }, { otherNames: seen.otherNames })] })
    const { results } = await push(boris, { clientId: 'b', mutations: [update(p.id, { birthPlace: 'Кострома' }, { birthPlace: seen.birthPlace })] })
    expect(results[0].status).toBe('applied')
    expect(results[0].overwrote).toBeUndefined()
    expect(row(p.id)).toMatchObject({ otherNames: 'Мельник', birthPlace: 'Кострома' })
  })

  it('the same field: the later change wins, names whose value it replaced, and one undo brings that value back', async () => {
    const p = card()
    await push(anna, { clientId: 'a', mutations: [update(p.id, { otherNames: 'Мельник' }, { otherNames: '' })] })
    // Boris typed on what he saw before Anna's change (offline, or at the same moment).
    const { results } = await push(boris, { clientId: 'b', mutations: [update(p.id, { otherNames: 'Пекарь' }, { otherNames: '' })] })
    expect(results[0].status).toBe('applied')
    expect(results[0].overwrote).toEqual([{ field: 'otherNames', theirs: 'Мельник', by: 'Anna' }])
    expect(row(p.id).otherNames).toBe('Пекарь')
    undo(boris, results[0].historyId!, 'undo')
    expect(row(p.id).otherNames).toBe('Мельник')
  })

  it('a list keeps merging item by item: both added facts stay', async () => {
    const p = card()
    const f1 = { id: 'f1', kind: 'Работа', date: '', place: '', note: 'мельница' }
    const f2 = { id: 'f2', kind: 'Служба', date: '', place: '', note: 'флот' }
    await push(anna, { clientId: 'a', mutations: [update(p.id, { facts: [f1] }, { facts: [] })] })
    await push(boris, { clientId: 'b', mutations: [update(p.id, { facts: [f2] }, { facts: [] })] })
    expect((JSON.parse(row(p.id).facts) as { id: string }[]).map((f) => f.id).sort()).toEqual(['f1', 'f2'])
  })

  it('change a line, then remove it: two history entries; undoing the removal brings back the same line as it was just before', async () => {
    const a = card(), b = card()
    const add = await push(anna, { clientId: 'c', mutations: [{ id: mid(), entity: 'tie', op: 'add', key: 'tie:t', payload: { aId: a.id, bId: b.id, kind: 'close' } }] })
    const id = (add.results[0].result as { id: string }).id
    const kind = await push(anna, { clientId: 'c', mutations: [{ id: mid(), entity: 'tie', op: 'update', key: `tie:${id}`, payload: { id, kind: 'emotional-support', direction: 'forward' } }] })
    const gone = await push(anna, { clientId: 'c', mutations: [{ id: mid(), entity: 'tie', op: 'remove', key: `tie:${id}`, payload: { id } }] })
    expect(new Set([add.results[0].historyId, kind.results[0].historyId, gone.results[0].historyId]).size).toBe(3)
    undo(anna, gone.results[0].historyId!, 'undo')
    const back = getDb().select().from(schema.ties).where(eq(schema.ties.id, id)).get()
    expect(kind.results[0].status).toBe('applied')
    expect(back).toMatchObject({ id, kind: 'emotional-support', direction: 'forward' })
  })

  it('a reader, a token and a guest cannot send changes', async () => {
    const p = card()
    expect((await push(reader, { clientId: 'r', mutations: [update(p.id, { otherNames: 'x' })] })).results[0]).toMatchObject({ status: 'rejected', httpStatus: 403 })
    await expect(push({ ...anna, tokenId: 't' }, { clientId: 't', mutations: [] })).rejects.toThrow(/forbidden/)
    await expect(push({ ...anna, guest: { viewId: null, only: null } }, { clientId: 'g', mutations: [] })).rejects.toThrow(/forbidden/)
    expect(row(p.id).otherNames).toBe('')
  })

  it('a reader is told the same whether a record is there or not, and whatever it holds', async () => {
    const p = card(), q = card()
    const tie = getDb().insert(schema.ties).values({ id: `tie-${n}`, aId: p.id, bId: q.id, kind: 'conflict', createdAt: 1, updatedAt: 1 }).returning().get()
    const page = getDb().insert(schema.pages).values({ id: `page-${n}`, personId: p.id, title: 'T', content: '[]', position: 1, updatedAt: 5 }).returning().get()
    const send = async (name: string, payload: Record<string, unknown>) => {
      const [entity, op] = name.split('.')
      const m = { id: mid(), entity, op, key: `${entity}:${payload.id}`, payload }
      const { id: _, ...answer } = (await push(reader, { clientId: 'r', mutations: [m] })).results[0]
      void _
      expect(getDb().select().from(schema.syncReceipts).where(eq(schema.syncReceipts.id, m.id)).get()).toBeUndefined()
      return answer
    }
    const guesses: [string, Record<string, unknown>][] = [
      ['person.delete', { id: 'nobody' }], ['person.delete', { id: p.id }], ['person.delete', { id: p.id, seen: { updatedAt: 0 } }], ['person.delete', { id: p.id, seen: { links: 1 } }], ['person.delete', { id: p.id, seen: { links: 7 } }],
      ['page.delete', { id: 'nopage' }], ['page.delete', { id: page.id, seen: { updatedAt: 0 } }], ['page.delete', { id: page.id, seen: { ids: [] } }],
      ['tie.remove', { id: 'notie' }], ['tie.remove', { id: tie.id, seen: { tie: { kind: 'close' } } }], ['tie.remove', { id: tie.id }], ['tie.update', { id: 'notie', note: 'x' }], ['tie.update', { id: tie.id, note: 'x' }],
      ['person.update', { id: 'nobody', patch: { otherNames: 'x' }, seen: { otherNames: 'y' } }], ['person.update', { id: p.id, patch: { otherNames: 'x' }, seen: { otherNames: 'y' } }], ['person.update', { id: p.id }],
      ['relation.remove', { type: 'parent', id: 'nolink' }],
    ]
    for (const [name, payload] of guesses) expect(await send(name, payload), `${name} ${JSON.stringify(payload)}`).toEqual({ status: 'rejected', httpStatus: 403, error: 'forbidden' })
    expect(row(p.id)).toBeTruthy()
  })

  it('an unknown kind of change is refused, not guessed', async () => {
    const { results } = await push(anna, { clientId: 'c', mutations: [{ id: mid(), entity: 'person', op: 'explode', key: 'person:x', payload: { id: 'x' } }] })
    expect(results[0]).toMatchObject({ status: 'rejected', httpStatus: 400 })
  })

  it('a change and its receipt are written together: a failure inside the write leaves neither', async () => {
    const p = card()
    const id = mid()
    const receipt = () => { getDb().insert(schema.syncReceipts).values({ id, userId: anna.userId, at: Date.now() }).run() }
    await expect(withTransactionHook(receipt, () => people.updatePerson(anna, p.id, { birthDate: '1900', deathDate: '1800' } as never))).rejects.toThrow()
    expect(getDb().select().from(schema.syncReceipts).where(eq(schema.syncReceipts.id, id)).get()).toBeUndefined()
    const ok = await withTransactionHook(receipt, () => people.updatePerson(anna, p.id, { otherNames: 'Столяр' } as never))
    expect(ok.ran).toBe(true)
    expect(getDb().select().from(schema.syncReceipts).where(eq(schema.syncReceipts.id, id)).get()).toBeTruthy()
  })
})
