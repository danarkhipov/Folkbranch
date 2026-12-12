// Model-based runs of the outbox against the real server: random edits by several browsers through a network that drops,
// repeats, cuts answers and restarts the server, browsers that go offline and restart. Whatever happens, once the network
// heals: every change is applied exactly once, nothing is left unsent or silently dropped, each browser's changes to a record
// land in the order made, and every field holds the change the server applied last.
import { eq, inArray, sql } from 'drizzle-orm'
import fc from 'fast-check'
import * as Y from 'yjs'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { pageText } from '../lib/page-text'
import { applyEdit, fromB64, join, persist, resetDocs } from '../lib/sync-server/doc-store'
import { applyJson, jsonFromDoc } from '../lib/sync-server/page-doc'
import { fakeClock, makeClient, network, seeded, type Faults } from './sync-sim'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const FIELDS = ['otherNames', 'maidenName', 'patronymic'] as const

type Cmd =
  | { t: 'edit'; c: number; p: number; f: number }
  | { t: 'offline' | 'online' | 'restart'; c: number }
  | { t: 'wait'; ms: number }

const cmd = (clients: number): fc.Arbitrary<Cmd> => fc.oneof(
  { weight: 6, arbitrary: fc.record({ t: fc.constant('edit' as const), c: fc.nat(clients - 1), p: fc.nat(2), f: fc.nat(FIELDS.length - 1) }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constantFrom('offline' as const, 'online' as const, 'restart' as const), c: fc.nat(clients - 1) }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 20_000 }) }) },
)

const faultsArb: fc.Arbitrary<Faults> = fc.record({
  drop: fc.double({ min: 0, max: 0.4, noNaN: true }),
  loseAnswer: fc.double({ min: 0, max: 0.4, noNaN: true }),
  duplicate: fc.double({ min: 0, max: 0.3, noNaN: true }),
  crashMidBatch: fc.double({ min: 0, max: 0.3, noNaN: true }),
  busy: fc.double({ min: 0, max: 0.2, noNaN: true }),
})

let run = 0

describe('the outbox under faults (model-based)', () => {
  it('converges: every change applied once, none lost, in order per record, last applied wins', async () => {
    await fc.assert(fc.asyncProperty(fc.array(cmd(3), { minLength: 5, maxLength: 40 }), faultsArb, fc.integer(), async (cmds, faults, seed) => {
      run++
      const random = seeded(seed)
      const { clock, advance } = fakeClock()
      const log = { applied: [] as string[] }
      const live: Faults = { ...faults }
      const net = network(random, live, log)
      const persons = [0, 1, 2].map((i) => people.createPerson(owner, { givenName: `Сим${run}-${i}` }).id)
      const clients = [0, 1, 2].map((i) => makeClient(`c${i}`, { userId: `sim-${run}-${i}`, name: `Sim ${i}`, role: 'editor', personId: null }, clock, random, net))
      /** What each browser last saw or wrote of each field: its `seen`. */
      const view = clients.map(() => new Map<string, string>())
      let k = 0
      for (const c of cmds) {
        if (c.t === 'wait') { await advance(c.ms); continue }
        const client = clients[c.c]
        if (c.t === 'offline') client.online = false
        else if (c.t === 'online') { client.online = true; client.engine.flush() }
        else if (c.t === 'restart') (client as typeof client & { restart: () => void }).restart()
        else if (c.t === 'edit') {
          const id = persons[c.p], field = FIELDS[c.f]
          const key = `${id}.${field}`
          // Online, the browser has the server's value; offline, what it saw or wrote last.
          const fresh = String((people.getPersonRow(id) as Record<string, unknown>)[field] ?? '')
          const seen = client.online && !client.engine.pending().some((m) => m.key === `person:${id}`) ? fresh : view[c.c].get(key) ?? fresh
          const value = `${client.name}-${++k}`
          view[c.c].set(key, value)
          const { id: mid } = await client.engine.mutate('person', 'update', { id, patch: { [field]: value }, seen: { [field]: seen } }, { key: `person:${id}` })
          client.made.push(client.engine.all().find((m) => m.id === mid)!)
        }
        await advance(50)
      }
      // The network heals and everyone comes back.
      for (const f of Object.keys(live) as (keyof Faults)[]) live[f] = 0
      for (const c of clients) { c.online = true; c.engine.flush() }
      for (let i = 0; i < 40 && clients.some((c) => c.engine.all().length); i++) await advance(30_000)

      const made = clients.flatMap((c) => c.made)
      // Nothing left unsent, nothing held: every change reached the server.
      for (const c of clients) expect(c.engine.all().map((m) => ({ key: m.key, held: m.held, payload: m.payload }))).toEqual([])
      // Exactly once: one receipt per change, and the server applied each one once.
      // The receipt is written in the transaction of its change, so their order is the order the server applied them in.
      const receipts = made.length ? getDb().select({ id: schema.syncReceipts.id }).from(schema.syncReceipts).where(inArray(schema.syncReceipts.id, made.map((m) => m.id))).orderBy(sql`rowid`).all() : []
      expect(receipts.length).toBe(made.length)
      const order = receipts.map((r) => r.id)
      expect(new Set(log.applied).size).toBe(log.applied.length)
      expect(new Set(log.applied)).toEqual(new Set(made.map((m) => m.id)))
      // In the order made, per browser and record.
      for (const c of clients) {
        const mine = order.filter((id) => c.made.some((m) => m.id === id))
        for (const key of new Set(c.made.map((m) => m.key))) expect(mine.filter((id) => c.made.find((m) => m.id === id)!.key === key)).toEqual(c.made.filter((m) => m.key === key).map((m) => m.id))
      }
      // No applied change was undone by another: each field holds the value of the last change the server applied to it.
      const byId = new Map(made.map((m) => [m.id, m]))
      for (const id of persons) for (const field of FIELDS) {
        const last = [...order].reverse().map((x) => byId.get(x)!).find((m) => m.payload.id === id && field in (m.payload.patch as object))
        const row = people.getPersonRow(id) as Record<string, unknown>
        expect(row[field] ?? '').toBe(last ? (last.payload.patch as Record<string, string>)[field] : '')
      }
      for (const c of clients) c.engine.stop()
    }), { numRuns: 30, seed: 20261209 })
  }, 120_000)
})

/** Shared page text through a faulty channel: browsers type, drop off, come back with what they typed offline. */
describe('pages edited together under faults (model-based)', () => {
  it('every word typed anywhere ends in every copy and in the stored page, and all copies are the same', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.record({ who: fc.nat(2), offline: fc.boolean(), drop: fc.boolean(), dup: fc.boolean() }), { minLength: 3, maxLength: 25 }), fc.integer(), async (steps, seed) => {
      resetDocs()
      const random = seeded(seed)
      const person = people.createPerson(owner, { givenName: `Текст${++run}` })
      const pageId = pages.createPage(owner, { personId: person.id, title: 'Жизнь', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Начало.', styles: {} }] }] }).id
      const actor = (i: number): Actor => ({ userId: `w${i}`, name: `Writer ${i}`, role: 'editor', personId: null })
      const docs = [0, 1, 2].map(() => new Y.Doc())
      const epochs: string[] = []
      const connect = (i: number) => {
        join(pageId, { id: `p${i}`, userId: `w${i}`, close: () => {}, send: (event, data) => {
          const d = data as { update?: string; epoch?: string }
          if (event === 'init') epochs[i] = d.epoch!
          if (d.update) Y.applyUpdate(docs[i], fromB64(d.update), 'server')
        } }, Y.encodeStateVector(docs[i]))
      }
      docs.forEach((_, i) => connect(i))
      const online = [true, true, true]
      const words: string[] = []
      for (const [n, s] of steps.entries()) {
        const doc = docs[s.who]
        if (s.offline !== !online[s.who]) {
          online[s.who] = !s.offline
          // Back: it hears what it missed (and sends what it typed offline below, at the end).
          if (online[s.who]) connect(s.who)
        }
        const word = `слово${n}w${s.who}`
        words.push(word)
        const before = Y.encodeStateVector(doc)
        const blocks = jsonFromDoc(doc)
        const at = Math.floor(random() * (blocks.length + 1))
        applyJson(doc, [...blocks.slice(0, at), { type: 'paragraph', content: [{ type: 'text', text: word, styles: {} }] }, ...blocks.slice(at)], 'Жизнь', 'local')
        const update = Y.encodeStateAsUpdate(doc, before)
        if (online[s.who] && !s.drop) {
          applyEdit(actor(s.who), pageId, epochs[s.who], update, `p${s.who}`)
          if (s.dup) applyEdit(actor(s.who), pageId, epochs[s.who], update, `p${s.who}`)
        }
        if (random() < 0.2) persist(pageId)
      }
      // Everyone online; each sends what the server lacks (what the provider does on every reconnect).
      for (let i = 0; i < 3; i++) {
        connect(i)
        applyEdit(actor(i), pageId, epochs[i], Y.encodeStateAsUpdate(docs[i]), `p${i}`)
      }
      for (let i = 0; i < 3; i++) connect(i)
      persist(pageId)
      const stored = JSON.parse(getDb().select().from(schema.pages).where(eq(schema.pages.id, pageId)).get()!.content)
      const text = pageText('', stored)
      for (const w of words) expect(text).toContain(w)
      expect(text.match(/Начало\./g)).toHaveLength(1)
      for (const d of docs) expect(jsonFromDoc(d)).toEqual(stored)
    }), { numRuns: 25, seed: 4242 })
  }, 120_000)
})
