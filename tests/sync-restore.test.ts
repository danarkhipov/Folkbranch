// A restore or a replacing import must not be undone by an open or an offline browser: every page gets a new shared-editing
// epoch, the archive gets a new epoch for the outbox, the server refuses what carries an old one ("restored"), and the browser
// keeps what it had typed as a recoverable copy and reads the page again from the server.
import 'fake-indexeddb/auto'
import { eq } from 'drizzle-orm'
import * as Y from 'yjs'
import { afterEach, describe, expect, it } from 'vitest'
import { syncRoutes } from '../lib/api/routes/sync'
import { getDb, schema } from '../lib/db'
import { pagesReplaced } from '../lib/live'
import { importGedcom } from '../lib/ops/gedcom'
import type { Actor } from '../lib/ops/core'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import { pageText } from '../lib/page-text'
import { archiveEpoch, assertEpoch, Restored, rotateArchiveEpoch } from '../lib/sync-server/epoch'
import { applyEdit, EpochChanged, forgetSharedStates, fromB64, join, leave, persist, resetDocs, type DocClient } from '../lib/sync-server/doc-store'
import { applyJson, jsonFromDoc } from '../lib/sync-server/page-doc'
import { push } from '../lib/sync-server/push'
import { createSyncEngine, type Mutation, type Transport } from '../lib/sync/engine'
import { keptCopy, pageFromKept } from '../lib/sync/kept-page'
import { memoryStore } from '../lib/sync/store'
import { fakeClock } from './sync-sim'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const anna: Actor = { userId: 'anna', name: 'Anna', role: 'editor', personId: null }
const para = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text, styles: {} }] })
const stored = (id: string) => getDb().select().from(schema.pages).where(eq(schema.pages.id, id)).get()!
const textOf = (id: string) => pageText('', JSON.parse(stored(id).content))
const rows = (id: string) => ({ ydoc: getDb().select().from(schema.pageYdocs).where(eq(schema.pageYdocs.pageId, id)).all(), log: getDb().select().from(schema.pageYupdates).where(eq(schema.pageYupdates.pageId, id)).all() })
let n = 0

function fresh(blocks = [para('Текст из копии.')]) {
  const person = people.createPerson(owner, { givenName: `Восстановление${++n}` })
  const page = pages.createPage(owner, { personId: person.id, title: 'Жизнь', content: blocks })
  return { pageId: page.id, personId: person.id }
}

/** A browser holding a page: its copy, the epoch it heard, and whether the server closed its line. */
/** `state`: what it held from an earlier visit; the server's first answer is then only recorded, as the page checks the epoch before it merges anything. */
function browser(pageId: string, name = `b${++n}`, state?: Uint8Array) {
  const doc = new Y.Doc()
  if (state) Y.applyUpdate(doc, state)
  const heard: { event: string; data: Record<string, string> }[] = []
  let epoch = ''
  let closed = false
  const client: DocClient = {
    id: name, userId: name,
    send: (event, data) => { const d = data as Record<string, string>; heard.push({ event, data: d }); if (event === 'init') epoch = d.epoch; if ((event === 'init' || event === 'update') && d.update && !(event === 'init' && state)) Y.applyUpdate(doc, fromB64(d.update), 'server') },
    close: () => { closed = true },
  }
  join(pageId, client, Y.encodeStateVector(doc))
  const write = (blocks: unknown[]) => { const before = Y.encodeStateVector(doc); applyJson(doc, blocks, 'Жизнь', 'local'); return applyEdit(anna, pageId, epoch, Y.encodeStateAsUpdate(doc, before), name) }
  return { doc, heard, epoch: () => epoch, closed: () => closed, write, text: () => pageText('', jsonFromDoc(doc)), leave: () => leave(pageId, name) }
}

afterEach(() => resetDocs())

describe('a restore gives every page a new shared-editing epoch', () => {
  it('forgets the state and the log, closes open lines, and makes each page again from its text under a new epoch', () => {
    const { pageId } = fresh([para('Старый текст.')])
    const b = browser(pageId)
    const old = b.epoch()
    b.write([para('Старый текст.'), para('Набрано после копии.')])
    expect(rows(pageId).log.length).toBeGreaterThan(0)
    // The copy comes back: the page's JSON is the old one again, the state tables of before are forgotten.
    getDb().update(schema.pages).set({ content: JSON.stringify([para('Старый текст.')]), updatedAt: Date.now() + 1 }).where(eq(schema.pages.id, pageId)).run()
    forgetSharedStates(null)
    expect(b.closed()).toBe(true)
    expect(rows(pageId)).toEqual({ ydoc: [], log: [] })
    const again = browser(pageId)
    expect(again.epoch()).not.toBe(old)
    expect(again.text()).toContain('Старый текст.')
    expect(again.text()).not.toContain('Набрано после копии.')
  })

  it('refuses an update that carries the old epoch, and merges nothing of it', () => {
    const { pageId } = fresh([para('Старый текст.')])
    const b = browser(pageId)
    const old = b.epoch()
    forgetSharedStates(null)
    const before = Y.encodeStateVector(b.doc)
    applyJson(b.doc, [para('Старый текст.'), para('Из прошлого.')], 'Жизнь', 'local')
    expect(() => applyEdit(anna, pageId, old, Y.encodeStateAsUpdate(b.doc, before), 'old')).toThrow(EpochChanged)
    persist(pageId)
    expect(textOf(pageId)).not.toContain('Из прошлого.')
  })

  it('answers 409 "restored" over the route, with a body that says so', async () => {
    const { pageId } = fresh()
    const b = browser(pageId)
    const old = b.epoch()
    forgetSharedStates(null)
    const route = syncRoutes.find((r) => r.method === 'POST' && r.path === 'sync/doc/:id')!
    const answer = await route.handler({ actor: owner, params: { id: pageId }, req: new Request('http://x/'), query: new URLSearchParams(), body: async () => ({ client: 'old', epoch: old, update: Buffer.from(Y.encodeStateAsUpdate(b.doc)).toString('base64') }) } as never) as Response
    expect(answer.status).toBe(409)
    expect(await answer.json()).toMatchObject({ code: 'restored' })
  })

  it('a browser holding newer state meets the restored page: its words are kept aside as a copy, the page shows the restored text', () => {
    const { pageId } = fresh([para('Из копии.')])
    const b = browser(pageId)
    b.write([para('Из копии.'), para('Набрано позже и уже сохранено.')])
    persist(pageId)
    const held = Y.encodeStateAsUpdate(b.doc)
    b.leave()
    // Restore: the page is what the copy had, everything shared is forgotten.
    getDb().update(schema.pages).set({ content: JSON.stringify([para('Из копии.')]), updatedAt: Date.now() + 1 }).where(eq(schema.pages.id, pageId)).run()
    resetDocs()
    forgetSharedStates(null)
    // It reconnects with its old copy (as y-indexeddb gave it) and its state vector.
    const back = browser(pageId, 'returning', held)
    const init = back.heard.find((h) => h.event === 'init')!
    expect(init.data.epoch).not.toBe('')
    const kept = keptCopy(back.doc, fromB64(init.data.update), pageId, false)
    expect(kept).not.toBeNull()
    expect(kept!.text).toContain('Набрано позже и уже сохранено.')
    // Starting over: a fresh document from the server's answer is the restored text and nothing else.
    const fromServer = new Y.Doc()
    Y.applyUpdate(fromServer, fromB64(init.data.update))
    expect(pageText('', jsonFromDoc(fromServer))).toContain('Из копии.')
    expect(pageText('', jsonFromDoc(fromServer))).not.toContain('Набрано позже')
    // The copy is a page of its own in words, one paragraph a line.
    const page = pageFromKept({ ...kept, personId: 'p1' })!
    expect(page.personId).toBe('p1')
    expect(page.blocks.map((x) => x.content[0].text).join(' ')).toContain('Набрано позже и уже сохранено.')
  })

  it('a copy holding the same words is not kept (a rebuilt cache is no news), but anything unsent always is', () => {
    const { pageId } = fresh([para('Одно и то же.')])
    const b = browser(pageId)
    const mine = Y.encodeStateAsUpdate(b.doc)
    b.leave()
    forgetSharedStates(null)
    const again = browser(pageId, 'again', mine)
    const init = again.heard.find((h) => h.event === 'init')!
    expect(keptCopy(again.doc, fromB64(init.data.update), pageId, false)).toBeNull()
    expect(keptCopy(again.doc, fromB64(init.data.update), pageId, true)).not.toBeNull()
  })

  it('only the named pages when some are replaced; the others keep their epoch and their open lines', () => {
    const a = fresh(), c = fresh()
    const ba = browser(a.pageId), bc = browser(c.pageId)
    const ea = ba.epoch(), ec = bc.epoch()
    pagesReplaced([a.pageId])
    expect(ba.closed()).toBe(true)
    expect(bc.closed()).toBe(false)
    expect(browser(a.pageId).epoch()).not.toBe(ea)
    expect(browser(c.pageId).epoch()).toBe(ec)
  })
})

describe('a replacing import', () => {
  const file = (name: string) => `0 HEAD\n1 GEDC\n2 VERS 5.5.1\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME ${name}\n1 SEX M\n0 TRLR\n`

  it('forgets the old pages\' shared state, closes their lines, and rotates the archive epoch', async () => {
    const { pageId } = fresh()
    const b = browser(pageId)
    const old = b.epoch()
    const archive = archiveEpoch()
    importGedcom(owner, file('Иван /Новый/'), 'replace')
    expect(b.closed()).toBe(true)
    expect(rows(pageId)).toEqual({ ydoc: [], log: [] })
    expect(archiveEpoch()).not.toBe(archive)
    // The page itself is gone with the old tree; nothing can be merged into anything.
    await expect(Promise.resolve().then(() => applyEdit(anna, pageId, old, new Uint8Array([0, 0]), 'x'))).rejects.toThrow()
  })

  it('a merge or an addition leaves every epoch alone', () => {
    const { pageId } = fresh()
    const b = browser(pageId)
    const archive = archiveEpoch()
    importGedcom(owner, file('Пётр /Добавленный/'), 'add')
    expect(b.closed()).toBe(false)
    expect(archiveEpoch()).toBe(archive)
  })
})

describe('the outbox of a browser that was away over a restore', () => {
  it('is refused as a whole with "restored" (410), and applies nothing', async () => {
    const p = people.createPerson(owner, { givenName: 'Отложенный', surname: 'Тестов' })
    const heard = archiveEpoch()
    rotateArchiveEpoch()
    const m = { id: `m-${Date.now()}-abcdefgh`, entity: 'person', op: 'update', key: `person:${p.id}`, payload: { id: p.id, patch: { otherNames: 'Из прошлого' }, seen: { otherNames: '' } } }
    await expect(push(anna, { clientId: 'c', epoch: heard, mutations: [m] })).rejects.toBeInstanceOf(Restored)
    expect(getDb().select().from(schema.persons).where(eq(schema.persons.id, p.id)).get()!.otherNames).toBe('')
    expect(() => assertEpoch(heard)).toThrow(Restored)
  })

  it('goes through with the current epoch, and with none (a page that has not heard one yet); the answer names the epoch', async () => {
    const p = people.createPerson(owner, { givenName: 'Новый', surname: 'Тестов' })
    const m = (v: string) => ({ id: `m-${Date.now()}-${v}-abcdef`, entity: 'person', op: 'update', key: `person:${p.id}`, payload: { id: p.id, patch: { otherNames: v }, seen: {} } })
    const a = await push(anna, { clientId: 'c', epoch: archiveEpoch(), mutations: [m('один')] })
    expect(a.results[0].status).toBe('applied')
    expect(a.epoch).toBe(archiveEpoch())
    const b = await push(anna, { clientId: 'c', mutations: [m('два')] })
    expect(b.results[0].status).toBe('applied')
  })

  it('the route answers 410 with code "restored" and the new epoch', async () => {
    const route = syncRoutes.find((r) => r.method === 'POST' && r.path === 'sync/push')!
    const old = archiveEpoch()
    const now = rotateArchiveEpoch()
    const answer = await route.handler({ actor: anna, params: {}, req: new Request('http://x/'), query: new URLSearchParams(), body: async () => ({ clientId: 'c', epoch: old, mutations: [] }) } as never) as Response
    expect(answer.status).toBe(410)
    expect(await answer.json()).toMatchObject({ code: 'restored', epoch: now })
  })

  it('the engine keeps every waiting change aside in the recovery list, tells the page, and sends nothing of it later', async () => {
    const { clock, advance } = fakeClock()
    const store = memoryStore()
    const sent: Mutation[][] = []
    let restored = 0
    const transport: Transport = { async push(ms) { sent.push(ms); throw Object.assign(new Error('restored'), { status: 410, code: 'restored' }) } }
    let k = 0
    const engine = createSyncEngine({ transport, store, user: 'u1', clock, random: () => 0.5, newId: () => `id-${++k}-xxxxxxxx`, onRestored: (kept) => { restored = kept } })
    const first = await engine.mutate('person', 'update', { id: 'a', patch: { otherNames: 'x' } }, { key: 'person:a' })
    await engine.mutate('person', 'update', { id: 'b', patch: { otherNames: 'y' } }, { key: 'person:b' })
    await advance(1000)
    expect(sent).toHaveLength(1)
    expect(restored).toBe(2)
    expect(engine.status()).toMatchObject({ phase: 'idle', pending: 0, held: 0 })
    const kept = await engine.recovery()
    expect(kept.map((x) => (x.value as { reason: string }).reason)).toEqual(['restored', 'restored'])
    expect(kept.map((x) => ((x.value as { value: Mutation }).value).payload.id).sort()).toEqual(['a', 'b'])
    expect((await first.saved).status).toBe('rejected')
    // Nothing is sent again by itself.
    await advance(120_000)
    expect(sent).toHaveLength(1)
  })
})
