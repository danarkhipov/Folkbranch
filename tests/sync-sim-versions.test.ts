// Model-based runs across versions (docs/UPDATE-SAFETY.md): pages of protocol 1 and 2 against a server that is deployed, rolled
// back and restarted at random, with a network that drops and cuts answers, pages that go offline, are closed and reopened
// (an older page reopens as the new version, its outbox migrated), and a raised minimum that sends old pages to reload.
// Whatever happens, once the versions agree and the network heals: every change made anywhere is applied exactly once, none
// is applied while its page and the server disagree, none is lost or left behind, and each field holds the last applied value.
import { inArray, sql } from 'drizzle-orm'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import * as people from '../lib/ops/people'
import { createSyncEngine, type Mutation, type PushResult, type SyncEngine } from '../lib/sync/engine'
import { prepareOutbox } from '../lib/sync/outbox-schema'
import { mayWrite, skew } from '../lib/sync/protocol'
import { memoryStore } from '../lib/sync/store'
import { push } from '../lib/sync-server/push'
import { fakeClock, seeded } from './sync-sim'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const FIELDS = ['otherNames', 'maidenName'] as const

const cmds = fc.array(fc.oneof(
  { weight: 6, arbitrary: fc.record({ t: fc.constant('edit' as const), c: fc.nat(2), p: fc.nat(1), f: fc.nat(1) }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constantFrom('offline' as const, 'online' as const, 'reload' as const, 'kill' as const), c: fc.nat(2) }) },
  { weight: 1, arbitrary: fc.record({ t: fc.constantFrom('rollback' as const, 'deploy' as const, 'raiseMin' as const, 'restart' as const) }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 30_000 }) }) },
), { minLength: 5, maxLength: 40 })

let run = 0

describe('the outbox across deploys, rollbacks and old pages (model-based)', () => {
  it('every change applied exactly once, never across an incompatible pair, nothing lost', async () => {
    await fc.assert(fc.asyncProperty(cmds, fc.integer(), fc.double({ min: 0, max: 0.3, noNaN: true }), async (list, seed, faults) => {
      run++
      const random = seeded(seed)
      const { clock, advance } = fakeClock()
      /** The server: what it runs (its protocol and the window it takes writes from) and whether it is up. */
      const server = { build: 'b2', protocol: 2, min: 1, max: 2, up: true }
      const applied: string[] = []
      const violations: string[] = []
      const persons = [0, 1].map((i) => people.createPerson(owner, { givenName: `Версия${run}-${i}` }).id)
      interface Page { name: string; actor: Actor; protocol: number; online: boolean; store: ReturnType<typeof memoryStore>; engine: SyncEngine; made: Mutation[]; refused: boolean }
      const open = (page: Page) => {
        page.engine?.stop()
        page.refused = false
        page.engine = createSyncEngine({
          store: page.store, user: page.actor.userId, clock, random, online: () => page.online,
          canSend: () => !page.refused,
          prepare: () => prepareOutbox(page.store, `lock-${page.name}`, clock.now),
          transport: { async push(ms): Promise<PushResult[]> {
            if (!page.online || !server.up) throw new Error('unreachable')
            if (random() < faults) throw new Error('dropped')
            const s = skew({ build: `b${page.protocol}`, protocol: page.protocol }, server)
            // What the real route does before anything is read: a refusal, never a write.
            if (!mayWrite(s)) { page.refused = true; throw Object.assign(new Error(s), { status: 426 }) }
            const { results } = await push(page.actor, JSON.parse(JSON.stringify({ clientId: page.name, mutations: ms })), page.protocol)
            for (const r of results) if (r.status === 'applied') { applied.push(r.id); if (!mayWrite(skew({ build: '', protocol: page.protocol }, server))) violations.push(r.id) }
            if (random() < faults) throw new Error('answer lost')
            return JSON.parse(JSON.stringify(results))
          } },
        })
        void page.engine.start()
      }
      // Two pages of the current version, one of the previous protocol.
      const pages: Page[] = [2, 2, 1].map((protocol, i) => ({ name: `p${i}`, actor: { userId: `sv-${run}-${i}`, name: `Page ${i}`, role: 'editor', personId: null }, protocol, online: true, store: memoryStore(), made: [], refused: false } as unknown as Page))
      pages.forEach(open)
      let k = 0
      for (const c of list) {
        if (c.t === 'wait') { await advance(c.ms); continue }
        if (c.t === 'rollback') { server.protocol = 1; server.max = 1; server.build = 'b1'; pages.forEach((p) => { p.refused = false }) }
        else if (c.t === 'deploy') { server.protocol = 2; server.max = 2; server.build = 'b2'; pages.forEach((p) => { p.refused = false; p.engine.flush() }) }
        else if (c.t === 'raiseMin') { server.min = 2 }
        else if (c.t === 'restart') { server.up = false; await advance(3000); server.up = true }
        else {
          const cc = c as { t: string; c: number; p: number; f: number }
          const page = pages[cc.c]
          if (c.t === 'offline') page.online = false
          else if (c.t === 'online') { page.online = true; page.refused = false; page.engine.flush() }
          else if (c.t === 'kill') open(page)
          // A reload brings the newest version: the page's protocol becomes the server's own, and its outbox is migrated.
          else if (c.t === 'reload') { page.protocol = 2; open(page) }
          else {
            const id = persons[cc.p], field = FIELDS[cc.f]
            const value = `${page.name}-${++k}`
            const { id: mid } = await page.engine.mutate('person', 'update', { id, patch: { [field]: value } }, { key: `person:${id}` })
            page.made.push(page.engine.all().find((m) => m.id === mid)!)
          }
        }
        await advance(100)
      }
      // The versions agree again (the server runs the newest, old pages reloaded) and the network heals.
      faults = 0
      Object.assign(server, { build: 'b2', protocol: 2, max: 2, up: true })
      for (const p of pages) { if (p.protocol < server.min) p.protocol = 2; p.online = true; open(p); await p.engine.start() }
      for (let i = 0; i < 40 && pages.some((p) => p.engine.all().length); i++) await advance(30_000)

      const made = pages.flatMap((p) => p.made)
      for (const p of pages) expect(p.engine.all()).toEqual([])
      expect(violations).toEqual([])
      const receipts = made.length ? getDb().select({ id: schema.syncReceipts.id }).from(schema.syncReceipts).where(inArray(schema.syncReceipts.id, made.map((m) => m.id))).orderBy(sql`rowid`).all().map((r) => r.id) : []
      expect(receipts.length).toBe(made.length)
      expect(new Set(applied).size).toBe(applied.length)
      const byId = new Map(made.map((m) => [m.id, m]))
      for (const id of persons) for (const field of FIELDS) {
        const last = [...receipts].reverse().map((x) => byId.get(x)!).find((m) => m.payload.id === id && field in (m.payload.patch as object))
        expect((people.getPersonRow(id) as Record<string, unknown>)[field] ?? '').toBe(last ? (last.payload.patch as Record<string, string>)[field] : '')
      }
      pages.forEach((p) => p.engine.stop())
    }), { numRuns: 30, seed: 20261210 })
  }, 180_000)
})
