// Updates under open pages (docs/UPDATE-SAFETY.md): the handshake's policy table and its enforcement on the API, the recorded
// payloads of every protocol the server still takes, the browser outbox carried across versions, and deletes that are never
// applied blindly after an update or a stretch offline.
import fs from 'node:fs'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import * as Y from 'yjs'
import { describe, expect, it, vi } from 'vitest'
import { getDb, schema } from '../lib/db'
import { type Actor, undo } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { addTie } from '../lib/ops/ties'
import { listHistory } from '../lib/ops/settings'
import { createSyncEngine, type Mutation, type PushResult } from '../lib/sync/engine'
import { announceSchema, migrateRecord, prepareOutbox, Unmigratable } from '../lib/sync/outbox-schema'
import { clientHeader, MIN_CLIENT_PROTOCOL, parseClient, parseServer, serverHeader, skew, SYNC_PROTOCOL, OUTBOX_SCHEMA, TAB_FORMAT } from '../lib/sync/protocol'
import { memoryStore } from '../lib/sync/store'
import { push } from '../lib/sync-server/push'
import { applyEdit, join, resetDocs } from '../lib/sync-server/doc-store'
import { fakeClock } from './sync-sim'

let hdrs = new Headers()
vi.mock('next/headers', () => ({ headers: async () => hdrs }))

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const anna: Actor = { userId: 'anna', name: 'Anna', role: 'editor', personId: null }
const boris: Actor = { userId: 'boris', name: 'Boris', role: 'editor', personId: null }
let n = 0
const mid = () => `u-${Date.now().toString(36)}-${++n}-abcdef`
const card = (name = 'Обнов') => people.createPerson(owner, { givenName: `${name}${++n}`, surname: 'Тест', living: false, deathDate: '1950' } as never)
const one = async (actor: Actor, m: Record<string, unknown>, protocol = SYNC_PROTOCOL) => (await push(actor, { clientId: 'c', mutations: [{ id: mid(), key: 'k', ...m }] }, protocol)).results[0]
const SERVER = { build: '2.0.0-a', protocol: 2, min: 1, max: 2 }

describe('the handshake: who may write to whom', () => {
  it('is the policy table of docs/UPDATE-SAFETY.md', () => {
    expect(skew({ build: '2.0.0-a', protocol: 2 }, SERVER)).toBe('current')
    expect(skew({ build: '1.9.9-z', protocol: 2 }, SERVER)).toBe('update-available')
    expect(skew({ build: '', protocol: 1 }, SERVER)).toBe('update-available')
    expect(skew({ build: 'x', protocol: 0 }, SERVER)).toBe('client-too-old')
    expect(skew({ build: 'x', protocol: 3 }, SERVER)).toBe('server-too-old')
  })
  it('reads both headers, and a page with none is protocol 1 (built before the handshake)', () => {
    expect(parseClient(clientHeader({ build: '2.0.0-a', protocol: 2 }))).toEqual({ build: '2.0.0-a', protocol: 2 })
    expect(parseClient(null)).toEqual({ build: '', protocol: 1 })
    expect(parseClient('nonsense')).toEqual({ build: '', protocol: 1 })
    expect(parseServer(serverHeader(SERVER))).toEqual(SERVER)
    expect(MIN_CLIENT_PROTOCOL).toBeLessThanOrEqual(SYNC_PROTOCOL)
  })

  const route = async (method: string, p: string[], headers: Record<string, string>) => {
    hdrs = new Headers({ host: 'localhost', origin: 'http://localhost', ...headers })
    const mod = await import('../app/api/v1/[...path]/route')
    return (mod as unknown as Record<string, (r: Request, c: unknown) => Promise<Response>>)[method](new Request(`http://localhost/api/v1/${p.join('/')}`, { method, headers: hdrs, ...(method === 'GET' ? {} : { body: JSON.stringify({ clientId: 'c', mutations: [] }) }) }), { params: Promise.resolve({ path: p }) })
  }
  it('refuses writes of a page newer than the server, or older than it takes, with 426 and the reason; reads still work', async () => {
    const newer = await route('POST', ['sync', 'push'], { 'x-folkbranch-client': `9.9.9/${SYNC_PROTOCOL + 1}` })
    expect(newer.status).toBe(426)
    expect(await newer.json()).toMatchObject({ reason: 'server-too-old' })
    const older = await route('POST', ['persons'], { 'x-folkbranch-client': `0.1.0/${MIN_CLIENT_PROTOCOL - 1}` })
    expect(older.status).toBe(426)
    expect(await older.json()).toMatchObject({ reason: 'client-too-old', reloadHint: true })
    // A read is answered as usual (here: not signed in), never 426.
    const read = await route('GET', ['graph'], { 'x-folkbranch-client': `9.9.9/${SYNC_PROTOCOL + 1}` })
    expect(read.status).not.toBe(426)
  })
  it('says which server answered on every response, and never refuses a program with a token', async () => {
    const res = await route('GET', ['nothing-here'], {})
    expect(parseServer(res.headers.get('x-folkbranch-server'))?.protocol).toBe(SYNC_PROTOCOL)
    const token = await route('POST', ['persons'], { authorization: 'Bearer nope', 'x-folkbranch-client': `9.9.9/${SYNC_PROTOCOL + 5}` })
    expect(token.status).not.toBe(426)
  })
  it('GET /api/version tells the build and the window, and writes nothing', async () => {
    const { GET } = await import('../app/api/version/route')
    const v = await GET().json()
    expect(v).toMatchObject({ protocol: SYNC_PROTOCOL, minClientProtocol: MIN_CLIENT_PROTOCOL, maxClientProtocol: SYNC_PROTOCOL, state: 'ready' })
  })
})

describe('every recorded payload of protocol 1 is still accepted, and applied once', () => {
  const dir = path.join(__dirname, 'fixtures/sync-protocol/v1')
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'doc-edit.json')
  it('has the recorded payloads', () => expect(files.length).toBeGreaterThanOrEqual(6))
  for (const file of files) {
    it(file, async () => {
      const a = card(), b = card()
      const tie = addTie(owner, { aId: a.id, bId: b.id, kind: 'close' })
      const body = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8').replaceAll('$person', a.id).replaceAll('$other', b.id).replaceAll('$tie', tie.id))
      // The ids are fixed in the files: each run sends them under fresh ids, as a different page would.
      body.mutations = body.mutations.map((m: { id: string }) => ({ ...m, id: `${m.id}-${n}` }))
      const first = await push(anna, body, 1)
      expect(first.results.map((r) => r.status)).toEqual(body.mutations.map(() => 'applied'))
      const again = await push(anna, body, 1)
      expect(again.results.map((r) => r.status)).toEqual(body.mutations.map(() => 'duplicate'))
    })
  }
  it('doc-edit.json: a page edit of protocol 1 is applied', () => {
    resetDocs()
    const a = card()
    const id = pages.createPage(owner, { personId: a.id, title: 'Старое', content: [] }).id
    const doc = new Y.Doc()
    let epoch = ''
    join(id, { id: 'p', userId: 'anna', close: () => {}, send: (e, d) => { const x = d as { epoch?: string; update?: string }; if (e === 'init') { epoch = x.epoch!; Y.applyUpdate(doc, Buffer.from(x.update!, 'base64')) } } })
    const before = Y.encodeStateVector(doc)
    doc.getText('title').insert(0, '!')
    const body = JSON.parse(fs.readFileSync(path.join(dir, 'doc-edit.json'), 'utf8').replace('$epoch', epoch).replace('$update', Buffer.from(Y.encodeStateAsUpdate(doc, before)).toString('base64')))
    applyEdit(anna, id, body.epoch, Buffer.from(body.update, 'base64'), body.client)
    expect(doc.getText('title').toString()).toBe('!Старое')
  })
  it('a kind of change protocol 1 never had is refused with a reason (kept by the page), never guessed', async () => {
    const r = await one(anna, { entity: 'page', op: 'delete', payload: { id: 'x' } }, 1)
    expect(r).toMatchObject({ status: 'rejected', httpStatus: 426 })
  })
})

it('replays a v2 subtree delete once, and refuses operations added after v2', async () => {
  const a = card()
  const root = pages.createPage(owner, { personId: a.id, title: 'Bio', content: [] })
  const page = pages.createPage(owner, { personId: a.id, title: 'Note', parentPageId: root.id, content: [] })
  const recorded = fs.readFileSync(path.join(__dirname, 'fixtures/sync-protocol/v2/page-delete.json'), 'utf8')
  const body = JSON.parse(recorded.replaceAll('$page', page.id).replace('"$updated"', String(page.updatedAt)))
  expect((await push(anna, body, 2)).results[0].status).toBe('applied')
  expect((await push(anna, body, 2)).results[0].status).toBe('duplicate')
  expect(pages.listPages(owner, a.id).map(p => p.id)).toEqual([root.id])
  expect(await one(anna, { entity: 'contact', op: 'update', payload: { id: a.id, patch: { phone: '123' } } }, 2))
    .toMatchObject({ status: 'rejected', httpStatus: 426 })
})

describe('the outbox carried across versions', () => {
  const v1 = (over: Record<string, unknown> = {}) => ({ id: `r${++n}`, entity: 'person', op: 'update', key: 'person:p', payload: { id: 'p', patch: { otherNames: 'x' } }, user: 'u', at: n, interactiveUntil: 5, ...over })
  it('1 → 2 adds the schema, drops a dead screen wait, keeps everything the change says', () => {
    const out = migrateRecord(v1())
    expect(out).toMatchObject({ schema: 2, entity: 'person', op: 'update', payload: { id: 'p', patch: { otherNames: 'x' } } })
    expect(out).not.toHaveProperty('interactiveUntil')
    expect(migrateRecord(out)).toEqual(out)
  })
  it('a record it cannot carry over, or one from a newer version, is refused with a reason', () => {
    expect(() => migrateRecord(v1({ entity: 'place', op: 'explode' }))).toThrow(Unmigratable)
    expect(() => migrateRecord({ ...v1(), schema: OUTBOX_SCHEMA + 1 })).toThrow(/newer/)
  })
  it('a whole outbox: migrated once, the unmigratable kept in the recovery list, nothing dropped', async () => {
    const store = memoryStore()
    const good = v1(), bad = v1({ entity: 'place', op: 'explode' })
    await store.put('outbox', good.id, good)
    await store.put('outbox', bad.id, bad)
    expect(await prepareOutbox(store, 'lock')).toBe('ok')
    expect((await store.all('outbox')).map((r) => (r.value as Mutation).schema)).toEqual([2])
    expect((await store.all('recovery')).map((r) => r.key)).toEqual([`unmigratable:${bad.id}`])
    expect((await store.all('meta')).find((m) => m.key === 'schema')?.value).toBe(OUTBOX_SCHEMA)
    const again = JSON.stringify(store.data)
    await prepareOutbox(store, 'lock')
    expect(JSON.stringify(store.data)).toBe(again)
  })
  it('an outbox written by a newer version is left alone: this page neither reads, sends nor deletes it', async () => {
    const store = memoryStore()
    await store.put('meta', 'schema', OUTBOX_SCHEMA + 1)
    const future = { ...v1(), schema: OUTBOX_SCHEMA + 1, payload: { something: 'new' } }
    await store.put('outbox', future.id, future)
    const { clock, advance } = fakeClock()
    const sent: Mutation[][] = []
    const engine = createSyncEngine({ store, user: 'u', clock, transport: { async push(ms) { sent.push(ms); return ms.map((m) => ({ id: m.id, status: 'applied' as const })) } }, prepare: () => prepareOutbox(store, 'lock') })
    await engine.start()
    await engine.mutate('person', 'update', { id: 'q', patch: {} }, { key: 'person:q' })
    await advance(5000)
    expect(sent).toEqual([])
    expect(engine.status().phase).toBe('paused')
    expect(store.data.outbox.get(future.id)).toEqual(future)
  })
  it('while the server takes no writes from this version (426), every change waits and is kept; it goes once the versions agree', async () => {
    const { clock, advance } = fakeClock()
    let allowed = true
    let refuse = true
    const sent: string[] = []
    const engine = createSyncEngine({ store: memoryStore(), user: 'u', clock, canSend: () => allowed, transport: { async push(ms): Promise<PushResult[]> {
      if (refuse) throw Object.assign(new Error('server-too-old'), { status: 426 })
      sent.push(...ms.map((m) => m.id)); return ms.map((m) => ({ id: m.id, status: 'applied' }))
    } } })
    const { id } = await engine.mutate('person', 'update', { id: 'p', patch: {} }, { key: 'person:p' })
    await advance(1000)
    expect(engine.status()).toMatchObject({ phase: 'paused', pending: 1 })
    await advance(10 * 60_000)
    expect(sent).toEqual([])
    allowed = false
    refuse = false
    engine.flush()
    await advance(1000)
    expect(sent).toEqual([])
    allowed = true
    engine.flush()
    await advance(1000)
    expect(sent).toEqual([id])
    expect(engine.status().phase).toBe('idle')
  })
})

describe('deletes after an update or offline are never applied blindly', () => {
  it('a line changed after it was deleted here: a question, nothing deleted, no receipt; "Delete anyway" deletes it once', async () => {
    const a = card(), b = card()
    const tie = addTie(owner, { aId: a.id, bId: b.id, kind: 'close' })
    const seen = { tie }
    await push(boris, { clientId: 'b', mutations: [{ id: mid(), entity: 'tie', op: 'update', key: `tie:${tie.id}`, payload: { id: tie.id, note: 'помирились' } }] })
    const id = mid()
    const held = (await push(anna, { clientId: 'a', mutations: [{ id, entity: 'tie', op: 'remove', key: `tie:${tie.id}`, payload: { id: tie.id, seen } }] })).results[0]
    expect(held).toMatchObject({ status: 'conflict', conflict: 'delete' })
    expect(getDb().select().from(schema.ties).where(eq(schema.ties.id, tie.id)).get()).toBeTruthy()
    expect(getDb().select().from(schema.syncReceipts).where(eq(schema.syncReceipts.id, id)).get()).toBeUndefined()
    const forced = (await push(anna, { clientId: 'a', mutations: [{ id, entity: 'tie', op: 'remove', key: `tie:${tie.id}`, payload: { id: tie.id, seen, force: true } }] })).results[0]
    expect(forced.status).toBe('applied')
    expect(getDb().select().from(schema.ties).where(eq(schema.ties.id, tie.id)).get()).toBeUndefined()
    expect((await push(anna, { clientId: 'a', mutations: [{ id, entity: 'tie', op: 'remove', key: `tie:${tie.id}`, payload: { id: tie.id, seen, force: true } }] })).results[0].status).toBe('duplicate')
  })
  it('a delete of what is already gone is done (a replay, or someone was first), not an error', async () => {
    expect(await one(anna, { entity: 'tie', op: 'remove', payload: { id: 'never-was' } })).toMatchObject({ status: 'applied', result: { gone: true } })
  })
  it('a card that got another link after it was deleted here is not deleted; one unchanged is, with Undo', async () => {
    const a = card(), b = card()
    const seen = { updatedAt: people.getPersonRow(a.id).updatedAt, links: 0 }
    addTie(owner, { aId: a.id, bId: b.id, kind: 'close' })
    expect(await one(anna, { entity: 'person', op: 'delete', payload: { id: a.id, seen } })).toMatchObject({ status: 'conflict', conflict: 'delete' })
    expect(people.getPersonRow(a.id)).toBeTruthy()
    const c = card()
    const ok = await one(anna, { entity: 'person', op: 'delete', payload: { id: c.id, seen: { updatedAt: people.getPersonRow(c.id).updatedAt, links: 0 } } })
    expect(ok.status).toBe('applied')
    expect(getDb().select().from(schema.persons).where(eq(schema.persons.id, c.id)).get()).toBeUndefined()
    undo(anna, ok.historyId!, 'undo')
    expect(people.getPersonRow(c.id).givenName).toBe(c.givenName)
  })
  it('a page with a page added inside it after it was deleted here is not deleted', async () => {
    const a = card()
    const root = pages.createPage(owner, { personId: a.id, title: 'Био', content: [] })
    const p = pages.createPage(owner, { personId: a.id, title: 'Война', parentPageId: root.id, content: [] })
    const seen = { updatedAt: p.updatedAt, ids: [p.id] }
    pages.createPage(owner, { personId: a.id, title: 'Письма', parentPageId: p.id, content: [] })
    expect(await one(anna, { entity: 'page', op: 'delete', payload: { id: p.id, seen } })).toMatchObject({ status: 'conflict', conflict: 'delete' })
    expect(pages.listPages(owner, a.id)).toHaveLength(3)
  })
  it('a page with 50 pages inside goes all at once, as one history entry, and a replay changes nothing', async () => {
    const a = card()
    const root = pages.createPage(owner, { personId: a.id, title: 'Био', content: [] })
    const top = pages.createPage(owner, { personId: a.id, title: 'Ветка', parentPageId: root.id, content: [] })
    let parent = top.id
    for (let i = 0; i < 50; i++) parent = pages.createPage(owner, { personId: a.id, title: `Глава ${i}`, parentPageId: i % 5 ? parent : top.id, content: [] }).id
    const ids = pages.subtreeIds(top.id)
    expect(ids).toHaveLength(51)
    const before = listHistory(owner, 100, a.id).length
    const m = { id: mid(), entity: 'page', op: 'delete', key: `page:${top.id}`, payload: { id: top.id, seen: { updatedAt: pages.getPage(owner, top.id).updatedAt, ids } } }
    expect((await push(anna, { clientId: 'a', mutations: [m] })).results[0].status).toBe('applied')
    expect(pages.listPages(owner, a.id).map((p) => p.id)).toEqual([root.id])
    expect(listHistory(owner, 100, a.id).length).toBe(before + 1)
    expect((await push(anna, { clientId: 'a', mutations: [m] })).results[0].status).toBe('duplicate')
    expect(listHistory(owner, 100, a.id).length).toBe(before + 1)
    undo(anna, listHistory(owner, 100, a.id)[0].id, 'undo')
    expect(pages.listPages(owner, a.id)).toHaveLength(52)
  })
  it('a delete a rule forbids (the main page while others are inside) is refused with the reason, never half done', async () => {
    const a = card()
    const root = pages.createPage(owner, { personId: a.id, title: 'Био', content: [] })
    pages.createPage(owner, { personId: a.id, title: 'Внутри', parentPageId: root.id, content: [] })
    const r = await one(anna, { entity: 'page', op: 'delete', payload: { id: root.id, seen: { updatedAt: pages.getPage(owner, root.id).updatedAt, ids: pages.subtreeIds(root.id).slice(0, 1) } } })
    expect(['rejected', 'conflict']).toContain(r.status)
    expect(pages.listPages(owner, a.id)).toHaveLength(2)
  })
  it('an edit of a card someone deleted is refused with who did it and how to bring it back; after that undo it applies', async () => {
    const a = card()
    people.deletePerson(boris, a.id)
    const m = { id: mid(), entity: 'person', op: 'update', key: `person:${a.id}`, payload: { id: a.id, patch: { otherNames: 'Офлайн' }, seen: { otherNames: '' } } }
    const r = (await push(anna, { clientId: 'a', mutations: [m] })).results[0]
    expect(r).toMatchObject({ status: 'rejected', httpStatus: 404, deleted: { by: 'Boris' } })
    undo(anna, r.deleted!.historyId, 'undo')
    expect((await push(anna, { clientId: 'a', mutations: [m] })).results[0].status).toBe('applied')
    expect(people.getPersonRow(a.id).otherNames).toBe('Офлайн')
  })
  it('a marker removed here but changed by someone meanwhile stays, and the page is told', async () => {
    const a = card()
    const marker = { id: 'mk1', kind: 'breadwinner', note: '' }
    people.updatePerson(owner, a.id, { markers: [marker] } as never)
    people.updatePerson(boris, a.id, { markers: [{ ...marker, note: 'кормилец семьи' }] } as never, { markers: [marker] })
    const r = await one(anna, { entity: 'person', op: 'update', payload: { id: a.id, patch: { markers: [] }, seen: { markers: [marker] } } })
    expect(r).toMatchObject({ status: 'applied', kept: [{ field: 'markers', id: 'mk1' }] })
    expect(JSON.parse(people.getPersonRow(a.id).markers)).toHaveLength(1)
  })
})

describe('tabs of one browser tell each other how they keep things', () => {
  it('an older one is answered, a newer one stops this one, and after a rollback this one says nothing', async () => {
    const said: unknown[] = [], channels: { onmessage?: (e: { data: unknown }) => void }[] = []
    vi.stubGlobal('BroadcastChannel', class { onmessage?: (e: { data: unknown }) => void; constructor() { channels.push(this) } postMessage(m: unknown) { said.push(m) } close() {} })
    const settle = () => new Promise((r) => setTimeout(r))
    try {
      const newer = vi.fn()
      let answer: (yes: boolean) => void = () => {}
      const asked = vi.fn(() => new Promise<boolean>((r) => { answer = r }))
      announceSchema('u1', newer, asked)
      // The server is restarting: an older tab says hello, and nothing is said to it yet.
      channels[0].onmessage!({ data: { schema: 2 } })
      await settle()
      expect([asked.mock.calls.length, said]).toEqual([1, []])
      answer(true)
      await settle()
      // Asked once more, for the tab that came while the first question was out.
      expect([asked.mock.calls.length, said]).toEqual([2, [{ schema: TAB_FORMAT }]])
      answer(true)
      await settle()
      expect(said).toHaveLength(2)
      channels[0].onmessage!({ data: { schema: TAB_FORMAT } })
      await settle()
      expect([asked.mock.calls.length, said.length, newer.mock.calls.length]).toEqual([2, 2, 0])
      channels[0].onmessage!({ data: { schema: TAB_FORMAT + 1 } })
      expect(newer).toHaveBeenCalledTimes(1)
      // Returned to an earlier version since: asked anew, and silent.
      channels[0].onmessage!({ data: { schema: 2 } })
      await settle()
      answer(false)
      await settle()
      expect(said).toHaveLength(2)
      // What is stored stays where 1.12 reads it.
      expect(OUTBOX_SCHEMA).toBe(2)
    } finally { vi.unstubAllGlobals() }
  })
})
