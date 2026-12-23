// The outbox's own rules, one at a time, with a fake clock and a scripted network; and its store on a real IndexedDB
// implementation (fake-indexeddb), including a full quota and records that cannot be read.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { createSyncEngine, type Mutation, type PushResult, type Transport } from '../lib/sync/engine'
import { BACKOFF_MS, classify, retryDelay } from '../lib/sync/retry'
import { indexedStore, memoryStore, type DurableStore } from '../lib/sync/store'
import { fakeClock } from './sync-sim'

const ok = (ms: Mutation[]): PushResult[] => ms.map((m) => ({ id: m.id, status: 'applied', ...(m.tempId ? { realId: `real-${m.tempId}` } : {}) }))

function scripted(answers: ((ms: Mutation[]) => PushResult[] | Error)[]) {
  const calls: Mutation[][] = []
  const transport: Transport = {
    async push(ms) {
      calls.push(JSON.parse(JSON.stringify(ms)))
      const next = answers.shift() ?? ok
      const out = next(ms)
      if (out instanceof Error) throw out
      return out
    },
  }
  return { transport, calls }
}

function setup(answers: Parameters<typeof scripted>[0] = [], store: DurableStore = memoryStore(), online = { v: true }) {
  const { clock, advance } = fakeClock()
  const net = scripted(answers)
  let n = 0
  const engine = createSyncEngine({ transport: net.transport, store, user: 'u1', clock, random: () => 0.5, online: () => online.v, newId: () => `id-${++n}-xxxxxxxx` })
  return { engine, advance, calls: net.calls, store, online, clock }
}
const change = (engine: ReturnType<typeof setup>['engine'], key = 'person:a', patch: Record<string, unknown> = { otherNames: 'x' }) => engine.mutate('person', 'update', { id: key.split(':')[1], patch }, { key })

describe('the retry policy', () => {
  it('waits 1, 2, 4, 8, 15 s, then 30 s, each within ±20 %, and never less than Retry-After', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map((a) => retryDelay(a, { random: () => 0.5 }))).toEqual([...BACKOFF_MS, 30000, 30000])
    expect(retryDelay(1, { random: () => 0 })).toBe(800)
    expect(retryDelay(1, { random: () => 1 })).toBe(1200)
    expect(retryDelay(1, { random: () => 0.5, retryAfter: 20 })).toBe(20000)
    expect(retryDelay(1, { random: () => 0.5, retryAfter: 99999 })).toBe(300000)
  })
  it('tells what may pass from what will not', () => {
    expect([undefined, 500, 503, 408, 425, 429].map((status) => classify({ status }))).toEqual(Array(6).fill('transient'))
    expect([401, 409, 403, 404, 413, 422].map((status) => classify({ status }))).toEqual(['auth', 'conflict', 'rejected', 'rejected', 'rejected', 'rejected'])
  })
})

describe('the outbox', () => {
  it('keeps a change in the store before anything is sent', async () => {
    const store = memoryStore()
    const seen: number[] = []
    const { clock, advance } = fakeClock()
    const engine = createSyncEngine({ store, user: 'u1', clock, transport: { async push(ms) { seen.push(store.data.outbox.size); return ok(ms) } } })
    await change(engine)
    await advance(1000)
    expect(seen).toEqual([1])
    expect(store.data.outbox.size).toBe(0)
  })

  it('sends a burst as one batch, in the order made, and is idle after', async () => {
    const { engine, advance, calls } = setup()
    for (const v of ['a', 'b', 'c']) await change(engine, 'person:a', { otherNames: v })
    expect(engine.status()).toMatchObject({ phase: 'saving', pending: 3 })
    await advance(1000)
    expect(calls).toHaveLength(1)
    expect(calls[0].map((m) => m.payload.patch)).toEqual([{ otherNames: 'a' }, { otherNames: 'b' }, { otherNames: 'c' }])
    expect(engine.status()).toMatchObject({ phase: 'idle', pending: 0 })
    expect(engine.status().lastSavedAt).not.toBeNull()
  })

  it('offline: waits, says how many, and sends when the network is back', async () => {
    const { engine, advance, calls, online } = setup()
    online.v = false
    await change(engine)
    await change(engine, 'person:b')
    await advance(60_000)
    expect(calls).toHaveLength(0)
    expect(engine.status()).toMatchObject({ phase: 'offline', pending: 2 })
    online.v = true
    engine.flush()
    await advance(10)
    expect(calls).toHaveLength(1)
    expect(engine.status().phase).toBe('idle')
  })

  it('a failure that may pass is retried by itself with the backoff, and Retry-After is honoured', async () => {
    const fail = () => Object.assign(new Error('x'), { status: 503 })
    const { engine, advance, calls } = setup([fail, fail, () => Object.assign(new Error('x'), { status: 429, retryAfter: 20 })])
    await change(engine)
    await advance(200)
    expect(calls).toHaveLength(1)
    expect(engine.status().phase).toBe('retrying')
    await advance(999)
    expect(calls).toHaveLength(2)
    await advance(1999)
    expect(calls).toHaveLength(3)
    // 429 asked for 20 s, longer than the planned 4 s.
    await advance(19_000)
    expect(calls).toHaveLength(3)
    await advance(1_100)
    expect(calls).toHaveLength(4)
    expect(engine.status().phase).toBe('idle')
  })

  it('after the planned tries it says it is stuck, and keeps trying', async () => {
    const fail = () => new Error('network')
    const { engine, advance, calls } = setup(Array(8).fill(fail))
    await change(engine)
    await advance(200 + 1000 + 2000 + 4000 + 8000 + 15000 + 100)
    expect(engine.status().phase).toBe('stalled')
    const before = calls.length
    await advance(31_000)
    expect(calls.length).toBe(before + 1)
  })

  it('a session that ended waits for the person, then goes on', async () => {
    const { engine, advance, calls } = setup([() => Object.assign(new Error('x'), { status: 401 })])
    await change(engine)
    await advance(60_000)
    expect(calls).toHaveLength(1)
    expect(engine.status().phase).toBe('auth')
    engine.flush()
    await advance(10)
    expect(engine.status().phase).toBe('idle')
  })

  it('a refused change is held with its reason, holds back only later changes to the same record, and comes back on Retry', async () => {
    const { engine, advance, calls } = setup([(ms) => ms.map((m) => (m.key === 'person:a' ? { id: m.id, status: 'rejected', httpStatus: 404, error: 'not found' } : { id: m.id, status: 'applied' }))])
    await change(engine, 'person:a')
    await change(engine, 'person:b')
    await advance(500)
    await change(engine, 'person:a', { otherNames: 'later' })
    await change(engine, 'person:c')
    await advance(500)
    expect(calls[1].map((m) => m.key)).toEqual(['person:c'])
    expect(engine.status()).toMatchObject({ phase: 'error', pending: 2, held: 1 })
    expect(engine.held()[0].held).toEqual({ kind: 'rejected', status: 404, reason: 'not found' })
    await engine.retry()
    await advance(500)
    expect(calls.at(-1)!.map((m) => m.payload.patch)).toEqual([{ otherNames: 'x' }, { otherNames: 'later' }])
    expect(engine.status().phase).toBe('idle')
  })

  it('a conflict says so; a change the person discards stays in the recovery list', async () => {
    const { engine, advance } = setup([(ms) => ms.map((m) => ({ id: m.id, status: 'conflict', httpStatus: 409, error: 'changed by someone else meanwhile: facts' }))])
    const { id } = await change(engine)
    await advance(500)
    expect(engine.status().phase).toBe('conflict')
    await engine.discard(id)
    expect(engine.status().phase).toBe('idle')
    const kept = await engine.recovery()
    expect(kept.map((r) => r.key)).toEqual([`discarded:${id}`])
    expect((kept[0].value.value as Mutation).payload).toEqual({ id: 'a', patch: { otherNames: 'x' } })
  })

  it('an answer that lacks a change, or says it is blocked, leaves it to go again', async () => {
    const { engine, advance, calls } = setup([(ms) => [{ id: ms[0].id, status: 'applied' }, { id: ms[1].id, status: 'blocked' }]])
    await change(engine, 'person:a')
    await change(engine, 'person:b')
    await change(engine, 'person:c')
    await advance(500)
    expect(calls[1].map((m) => m.key)).toEqual(['person:b', 'person:c'])
    expect(engine.status().phase).toBe('idle')
  })

  it('later changes name a record by its real id once the change that made it is applied', async () => {
    // The server applies the add and leaves the update for later (as after a failure inside the batch).
    const { engine, advance, calls } = setup([(ms) => [{ id: ms[0].id, status: 'applied', realId: 'real-1' }, { id: ms[1].id, status: 'blocked' }]])
    await engine.mutate('tie', 'add', { aId: 'a', bId: 'b', kind: 'close' }, { key: 'tie:tmp_abcd1', tempId: 'tmp_abcd1' })
    await engine.mutate('tie', 'update', { id: 'tmp_abcd1', note: 'n' }, { key: 'tie:tmp_abcd1' })
    await advance(500)
    expect(calls).toHaveLength(2)
    expect(calls[1][0].payload).toEqual({ id: 'real-1', note: 'n' })
  })

  it('Undo before a change is sent drops exactly that change; once it is on its way, cancel refuses (the history takes it back)', async () => {
    const { engine, advance, calls, online } = setup()
    online.v = false
    const kept = await change(engine, 'tie:a', { note: 'kept' })
    const undone = await change(engine, 'tie:b', { note: 'undone' })
    expect(await engine.cancel(undone.id)).toBe(true)
    expect(await undone.saved).toMatchObject({ status: 'rejected', error: 'cancelled' })
    online.v = true
    engine.flush()
    await advance(10)
    expect(calls.flat().map((m) => m.id)).toEqual([kept.id])
    expect(await engine.cancel(kept.id)).toBe(false)
  })

  it('a tab opened again finds what was not sent, and sends it', async () => {
    const store = memoryStore()
    const first = setup([], store, { v: false })
    await change(first.engine, 'person:a', { otherNames: 'offline' })
    first.engine.stop()
    const second = setup([], store)
    await second.engine.start()
    await second.advance(10)
    expect(second.calls.flat().map((m) => m.payload.patch)).toEqual([{ otherNames: 'offline' }])
    expect(store.data.outbox.size).toBe(0)
  })

  it('never sends another account’s changes kept on this device', async () => {
    const store = memoryStore()
    await store.put('outbox', 'x', { id: 'x', entity: 'person', op: 'update', key: 'person:a', payload: {}, user: 'someone-else', at: 1 })
    const { engine, advance, calls } = setup([], store)
    await engine.start()
    await advance(1000)
    expect(calls).toHaveLength(0)
    expect(store.data.outbox.has('x')).toBe(true)
  })

  it('an unreadable record is moved to the recovery list, never sent, never dropped, and the rest goes on', async () => {
    const store = memoryStore()
    await store.put('outbox', 'bad', { nonsense: true })
    await store.put('outbox', 'good', { id: 'good-123456', entity: 'person', op: 'update', key: 'person:a', payload: { id: 'a', patch: {} }, user: 'u1', at: 1 })
    const { engine, advance, calls } = setup([], store)
    await engine.start()
    await advance(10)
    expect(calls.flat().map((m) => m.id)).toEqual(['good-123456'])
    expect((await engine.recovery()).map((r) => r.key)).toEqual(['unreadable:bad'])
  })
})

describe('the store on IndexedDB', () => {
  it('keeps records across a reopen, as a reload would', async () => {
    const idb = new IDBFactory()
    const a = indexedStore('t1', idb)
    expect(await a.put('outbox', 'k', { id: 'k', v: 'я' })).toBe(true)
    const b = indexedStore('t1', idb)
    // Two consumers may start together while IndexedDB is still opening.
    const expected = [{ key: 'k', value: { id: 'k', v: 'я' } }]
    expect(await Promise.all([b.all('outbox'), b.all('outbox')])).toEqual([expected, expected])
    expect(b.durable()).toBe(true)
  })

  it('a record that cannot be read back is quarantined in the recovery list, as it was', async () => {
    const idb = new IDBFactory()
    const open = idb.open('t2', 1)
    open.onupgradeneeded = () => { for (const k of ['outbox', 'recovery', 'meta']) open.result.createObjectStore(k) }
    await new Promise((r) => { open.onsuccess = r })
    const tx = open.result.transaction('outbox', 'readwrite')
    tx.objectStore('outbox').put('{not json', 'broken')
    await new Promise((r) => { tx.oncomplete = r })
    open.result.close()
    const s = indexedStore('t2', idb)
    expect(await s.all('outbox')).toEqual([])
    expect(await s.all('recovery')).toEqual([{ key: 'corrupt:outbox:broken', value: { corrupt: true, raw: '{not json', from: 'outbox' } }])
    // Moved on disk too.
    expect(await indexedStore('t2', idb).all('recovery')).toHaveLength(1)
  })

  it('a full quota keeps the value in memory and says it is not kept on the device; the outbox still sends it', async () => {
    const idb = new IDBFactory()
    const s = indexedStore('t3', idb)
    await s.all('outbox')
    const real = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError') }
    try {
      expect(await s.put('outbox', 'k', { a: 1 })).toBe(false)
      expect(s.durable()).toBe(false)
      expect(await s.all('outbox')).toEqual([{ key: 'k', value: { a: 1 } }])
      const { engine, advance, calls } = setup([], s)
      await change(engine)
      expect(engine.status().durable).toBe(false)
      await advance(500)
      expect(calls).toHaveLength(1)
    } finally {
      IDBObjectStore.prototype.put = real
    }
  })

  it('no IndexedDB at all (an old or locked-down browser): memory, and no error', async () => {
    const s = indexedStore('t4', null)
    expect(await s.put('outbox', 'k', 1)).toBe(false)
    expect(await s.all('outbox')).toEqual([{ key: 'k', value: 1 }])
  })
})
