/**
 * Pages edited together: the server's copy of each open page's shared editing state (Yjs), what it keeps on disk, and who
 * is listening. One process serves everyone (as lib/live.ts), so the open pages are a plain map.
 *
 * What is on disk, and why nothing typed is lost:
 *  - `pages.content` (JSON) stays THE page. Every version, export, agent and old page reads it. It is written through
 *    `updatePage`, the same function as the REST route, so its checks, history entries and live events are the usual ones.
 *  - `page_ydocs` holds the shared state that matches that JSON (`json_hash`), written in the same transaction as the JSON.
 *  - `page_yupdates` holds each edit accepted since. An edit is written there BEFORE the editor is told it arrived, so an
 *    acknowledged edit survives a crash; the next persist folds the log into the state and the JSON, in one transaction.
 *  - The JSON changed another way (an undo, an agent, an older page, a restore): the change is made on the state that matches
 *    the old JSON and merged into the live state, so text typed meanwhile by someone else still merges (a CRDT merge, not
 *    a replacement).
 *  - No state, or a state that cannot be read: it is made again from the JSON under a new `epoch`. A browser holding the old
 *    epoch keeps its own copy aside (the recovery list) instead of merging two unrelated states.
 */
import { createHash } from 'node:crypto'
import { and, eq, inArray, lte, ne } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import * as Y from 'yjs'
import * as awarenessProtocol from 'y-protocols/awareness'
import { appendPageEdit, getDb, schema } from '@/lib/db'
import { onAccessRevoked, onAnnounce, onPagesReplaced, onWriteOut } from '@/lib/live'
import { DOC_FRAGMENT } from '@/lib/page-schema'
import { cursorColor } from '@/lib/sync/cursor-color'
import { SERVER } from '@/lib/sync/protocol'
import { type Actor, onItsOwn, OpError } from '@/lib/ops/core'
import { unsafeAddress, withoutUnsafeAddresses } from '@/lib/safe-link'
import { updatePage } from '@/lib/ops/pages'
import { applyJson, docFromJson, jsonFromDoc, titleOf } from './page-doc'

/** A pause in editing before the text is written to the page, and the longest a page goes unwritten while people type, ms. */
export const PERSIST_IDLE_MS = 2000
export const PERSIST_MAX_MS = 10000
/** An open page nobody listens to is let go after this, ms. */
const UNLOAD_MS = 60_000

/** The largest single edit, and the most the shared state of one page may hold: some room above the largest page (MAX_PAGE_BYTES) for its history. */
export const MAX_EDIT_BYTES = 8 * 1024 * 1024
export const MAX_STATE_BYTES = 32 * 1024 * 1024

export const collabOn = () => process.env.FOLKBRANCH_COLLAB !== 'off'

export interface DocClient {
  id: string
  userId: string
  send: (event: string, data: unknown) => void
  close: () => void
}

interface LiveDoc {
  pageId: string
  epoch: string
  doc: Y.Doc
  awareness: awarenessProtocol.Awareness
  db: unknown
  clients: Map<string, DocClient & { awarenessIds: Set<number> }>
  /** pages.updated_at this state was last reconciled with. */
  pageUpdatedAt: number
  /** Edits not yet written to the page, and who made them. */
  body: { changed: boolean }
  dirty: boolean
  firstDirtyAt: number
  authors: Map<string, Actor>
  lastLogId: number
  /** No less than the shared state takes: the last measure and every edit since. */
  bytes: number
  idle?: NodeJS.Timeout
  max?: NodeJS.Timeout
  unload?: NodeJS.Timeout
  /** The last write of the page failed (a refusal of the text): kept in the log, tried again with the next edit. `failedAt`: the last edit it had. */
  failed?: string; failedAt?: number
}

const hub = ((globalThis as unknown as { __familyDocs?: Map<string, LiveDoc> }).__familyDocs ??= new Map())

const hash = (s: string) => createHash('sha256').update(s).digest('base64url')
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')
export const fromB64 = (s: string) => new Uint8Array(Buffer.from(s, 'base64'))

function pageRow(pageId: string, changedSince?: number) {
  return getDb().select({ content: schema.pages.content, title: schema.pages.title, updatedAt: schema.pages.updatedAt }).from(schema.pages).where(and(eq(schema.pages.id, pageId), changedSince === undefined ? undefined : ne(schema.pages.updatedAt, changedSince))).get()
}

/** The stored state that matches the JSON on disk, made from the JSON when missing or unreadable; the JSON's own change applied if it moved. */
function baseState(pageId: string, page: { content: string; title: string }): { epoch: string; doc: Y.Doc } {
  const db = getDb()
  const t = schema.pageYdocs
  const row = db.select().from(t).where(eq(t.pageId, pageId)).get()
  const json = JSON.parse(page.content) as unknown[]
  if (row) {
    const doc = new Y.Doc({ gc: true })
    try {
      Y.applyUpdate(doc, new Uint8Array(row.state))
      if (row.jsonHash !== hash(page.content) || titleOf(doc) !== page.title) {
        // Written another way since: the change goes on top of the state of the JSON it replaced.
        applyJson(doc, json, page.title, 'server')
        db.update(t).set({ state: Buffer.from(Y.encodeStateAsUpdate(doc)), jsonHash: hash(page.content), updatedAt: Date.now() }).where(eq(t.pageId, pageId)).run()
      }
      return { epoch: row.epoch, doc }
    } catch (e) {
      console.error(`The shared state of page ${pageId} could not be read; it is made again from the page.`, e)
    }
  }
  const epoch = nanoid(12)
  const doc = docFromJson(json, page.title)
  db.transaction(() => {
    db.delete(schema.pageYupdates).where(eq(schema.pageYupdates.pageId, pageId)).run()
    db.insert(t).values({ pageId, epoch, state: Buffer.from(Y.encodeStateAsUpdate(doc)), jsonHash: hash(page.content), updatedAt: Date.now() })
      .onConflictDoUpdate({ target: t.pageId, set: { epoch, state: Buffer.from(Y.encodeStateAsUpdate(doc)), jsonHash: hash(page.content), updatedAt: Date.now() } }).run()
  })
  return { epoch, doc }
}

function load(pageId: string): LiveDoc {
  const ready = hub.get(pageId)
  if (ready && ready.db === getDb()) { if (reconcile(ready)) return ready }
  else if (ready) drop(ready)
  const page = pageRow(pageId)
  if (!page) throw Object.assign(new Error('not found'), { status: 404 })
  const { epoch, doc } = baseState(pageId, page)
  // Watch before replay too. A title edit must not reserialize legacy blocks through the current schema.
  const body = { changed: false }
  doc.getXmlFragment(DOC_FRAGMENT).observeDeep(() => { body.changed = true })
  // Edits accepted since the state was last written, in the order they came.
  const log = getDb().select().from(schema.pageYupdates).where(and(eq(schema.pageYupdates.pageId, pageId), eq(schema.pageYupdates.epoch, epoch))).orderBy(schema.pageYupdates.id).all()
  let lastLogId = 0, bytes = Y.encodeStateAsUpdate(doc).length
  const authors = new Map<string, Actor>()
  for (const u of log) {
    // Edits left by a stop are written in the names of the people who made them.
    if (!authors.has(u.userId)) {
      const user = getDb().select({ name: schema.user.name, role: schema.user.role, personId: schema.user.personId }).from(schema.user).where(eq(schema.user.id, u.userId)).get()
      if (user) authors.set(u.userId, { userId: u.userId, name: user.name, role: 'editor', personId: user.personId ?? null })
    }
    try { Y.applyUpdate(doc, new Uint8Array(u.update)) } catch (e) { console.error(`An edit of page ${pageId} could not be read`, e) }
    lastLogId = u.id
    bytes += u.update.length
  }
  const awareness = new awarenessProtocol.Awareness(doc)
  awareness.setLocalState(null)
  const live: LiveDoc = { body, pageId, epoch, doc, awareness, db: getDb(), clients: new Map(), pageUpdatedAt: page.updatedAt, dirty: log.length > 0, firstDirtyAt: Date.now(), authors, lastLogId, bytes }
  awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    const from = typeof origin === 'string' ? live.clients.get(origin) : undefined
    if (from) { added.forEach((id) => from.awarenessIds.add(id)); removed.forEach((id) => from.awarenessIds.delete(id)) }
    const changed = [...added, ...updated, ...removed]
    if (!changed.length) return
    const update = b64(awarenessProtocol.encodeAwarenessUpdate(awareness, changed))
    for (const c of live.clients.values()) if (c.id !== origin) safeSend(live, c, 'awareness', { update })
  })
  hub.set(pageId, live)
  // A log left by a stop before it was written to the page is written now.
  if (live.dirty) schedule(live)
  return live
}

function safeSend(live: LiveDoc, c: DocClient, event: string, data: unknown) {
  try { c.send(event, data) } catch { leave(live.pageId, c.id) }
}

function broadcast(live: LiveDoc, update: Uint8Array, except?: string) {
  const data = { update: b64(update) }
  for (const c of live.clients.values()) if (c.id !== except) safeSend(live, c, 'update', data)
}

/**
 * The page's JSON was written by something else (an undo, an agent, an older page): the change is merged into the live state.
 * False when the shared state was made again meanwhile: this one is let go, and nothing may be read from it or written by it.
 */
function reconcile(live: LiveDoc): boolean {
  const page = pageRow(live.pageId, live.pageUpdatedAt)
  const t = schema.pageYdocs
  const row = getDb().select({ epoch: t.epoch, jsonHash: t.jsonHash }).from(t).where(eq(t.pageId, live.pageId)).get()
  if (row && row.epoch !== live.epoch) { startOver(live, page); return false }
  if (!page) return true
  // The name is not in the hash: one given another way is merged below like the text, not written over.
  if (row && row.jsonHash === hash(page.content) && titleOf(live.doc) === page.title) { live.pageUpdatedAt = page.updatedAt; return true }
  const before = Y.encodeStateVector(live.doc)
  const { epoch, doc: base } = baseState(live.pageId, page)
  if (epoch !== live.epoch) { startOver(live, page); return false }
  live.pageUpdatedAt = page.updatedAt
  Y.applyUpdate(live.doc, Y.encodeStateAsUpdate(base), 'server')
  const diff = Y.encodeStateAsUpdate(live.doc, before)
  if (diff.length > 2) { live.failedAt = undefined; broadcast(live, diff) }
  return true
}

/**
 * The shared state was made again, under a new epoch: everyone starts over from the page, and each browser keeps its own copy
 * aside. What was typed here and not yet written to the page is written first, for the browser that typed it may be gone. When
 * the page was changed another way meanwhile (`theirs`), that text goes back on top at once, and the typed one is in the history.
 */
function startOver(live: LiveDoc, theirs?: { content: string; title: string }) {
  const typed = live.dirty ? { title: titleOf(live.doc), ...(live.body.changed ? { content: withoutUnsafeAddresses(jsonFromDoc(live.doc)) } : {}) } : null
  const actor = writerOf(live)
  drop(live)
  if (!typed) return
  try {
    const write = (text: { title: string; content?: unknown }) => onItsOwn(() => updatePage(actor, live.pageId, { ...text, intentional: true, separate: true }))
    write(typed)
    if (theirs) write({ title: theirs.title, content: JSON.parse(theirs.content) })
  } catch (e) {
    console.error(`What was typed on page ${live.pageId} before its shared state was made again could not be written:`, e)
  }
}

function schedule(live: LiveDoc) {
  clearTimeout(live.idle)
  live.idle = setTimeout(() => persist(live.pageId), PERSIST_IDLE_MS).unref()
  live.max ??= setTimeout(() => persist(live.pageId), PERSIST_MAX_MS).unref()
}

/** Who a burst of shared editing is written as: the one who edited, or the first with every name. */
function writerOf(live: LiveDoc): Actor {
  const all = [...live.authors.values()]
  if (!all.length) return { userId: 'system', name: '', role: 'editor', personId: null }
  return all.length === 1 ? all[0] : { ...all[0], name: all.map((a) => a.name).join(', ') }
}

/**
 * An address the page may not hold would have the whole text refused, everyone's typing with it. So only the address goes, in
 * the shared state too, where all who are on the page see it; the words stay.
 */
function dropUnsafe(live: LiveDoc, blocks: unknown[]) {
  const safe = withoutUnsafeAddresses(blocks)
  const before = Y.encodeStateVector(live.doc)
  applyJson(live.doc, safe, titleOf(live.doc), 'server')
  const diff = Y.encodeStateAsUpdate(live.doc, before)
  if (diff.length > 2) broadcast(live, diff)
  return jsonFromDoc(live.doc)
}

/**
 * Writes the live state to the page and the stored state, and clears the log, in one transaction. A burst of editing by the
 * same people is one history entry (updatePage's key), and an unchanged text writes nothing to the page.
 */
export function persist(pageId: string) {
  const live = hub.get(pageId)
  if (!live) return { written: false }
  // Another archive is open now (a restore): what belongs to the old one is not written into it.
  if (live.db !== getDb()) { drop(live); return { written: false } }
  clearTimeout(live.idle); clearTimeout(live.max)
  live.idle = live.max = undefined
  if (!live.dirty) return { written: false }
  const db = getDb(), actor = writerOf(live), wasFailed = !!live.failed
  let gone = false
  try {
    onItsOwn(() => db.transaction(() => {
      // Written by someone else at this very moment: merged first, so nothing of theirs is overwritten.
      if (!reconcile(live)) { gone = true; return }
      let blocks = live.body.changed ? jsonFromDoc(live.doc) : undefined
      if (blocks && unsafeAddress(blocks)) blocks = dropUnsafe(live, blocks)
      const title = titleOf(live.doc)
      updatePage(actor, pageId, { content: blocks, title, intentional: true })
      const page = pageRow(pageId)!
      live.pageUpdatedAt = page.updatedAt
      db.update(schema.pageYdocs).set({ state: Buffer.from(Y.encodeStateAsUpdate(live.doc)), jsonHash: hash(page.content), updatedAt: Date.now() }).where(eq(schema.pageYdocs.pageId, pageId)).run()
      db.delete(schema.pageYupdates).where(and(eq(schema.pageYupdates.pageId, pageId), lte(schema.pageYupdates.id, live.lastLogId))).run()
    }))
  } catch (e) {
    // The page refused the text (too large, a title too long): the edits stay in the log and the state, nothing is lost; tried again later.
    live.failed = (e as Error).message; live.failedAt = live.lastLogId
    // Only the state crosses the wire. Storage exceptions may include internal paths.
    if (!wasFailed) for (const c of live.clients.values()) safeSend(live, c, 'persistence', { failed: true })
    console.error(`Page ${pageId} could not be written from its shared state:`, e)
    return { written: false, error: live.failed }
  }
  if (gone) return { written: false }
  live.failed = live.failedAt = undefined
  live.body.changed = live.dirty = false
  live.authors.clear()
  if (wasFailed) for (const c of live.clients.values()) safeSend(live, c, 'persistence', { failed: false })
  if (!live.clients.size) scheduleUnload(live)
  return { written: true }
}

/** Whether another account has words in one of these pages that are not written yet. */
export const othersTyping = (userId: string, pageIds: string[]) => pageIds.some((id) => [...(hub.get(id)?.authors.keys() ?? [])].some((who) => who !== userId))

/** Every open page written now: before an export, a copy of the archive, or the server stopping. Not `again`: one refused as it is stays so. */
export function persistAll(again = true, only?: string) {
  for (const [id, live] of [...hub]) if ((!only || id === only) && (again || !live.failed || live.failedAt !== live.lastLogId)) persist(id)
}

function scheduleUnload(live: LiveDoc) {
  clearTimeout(live.unload)
  live.unload = setTimeout(() => { if (!live.clients.size && !live.dirty) drop(live) }, UNLOAD_MS).unref()
}

function drop(live: LiveDoc) {
  clearTimeout(live.idle); clearTimeout(live.max); clearTimeout(live.unload)
  for (const c of live.clients.values()) { try { c.close() } catch {} }
  live.awareness.destroy()
  live.doc.destroy()
  if (hub.get(live.pageId) === live) hub.delete(live.pageId)
}

/** Joins a page: the first message carries what this browser lacks, from its state vector, and who is there. */
export function join(pageId: string, client: DocClient, stateVector?: Uint8Array) {
  const live = load(pageId)
  clearTimeout(live.unload)
  const previous = live.clients.get(client.id)
  const connection = { ...client, awarenessIds: new Set<number>() }
  live.clients.set(client.id, connection)
  if (previous) {
    try { previous.close() } catch {}
    awarenessProtocol.removeAwarenessStates(live.awareness, [...previous.awarenessIds], 'server')
  }
  const states = [...live.awareness.getStates().keys()]
  try {
    client.send('init', {
      server: SERVER,
      failed: !!live.failed,
      epoch: live.epoch,
      update: b64(Y.encodeStateAsUpdate(live.doc, stateVector)),
      stateVector: b64(Y.encodeStateVector(live.doc)),
      ...(states.length ? { awareness: b64(awarenessProtocol.encodeAwarenessUpdate(live.awareness, states)) } : {}),
    })
  } catch (e) { leave(pageId, client.id); throw e }
  return () => { if (live.clients.get(client.id) === connection && hub.get(pageId) === live) leave(pageId, client.id) }
}

onAccessRevoked((userId) => {
  for (const live of hub.values()) for (const c of live.clients.values()) if (c.userId === userId) leave(live.pageId, c.id)
})

export function leave(pageId: string, clientId: string) {
  const live = hub.get(pageId)
  const c = live?.clients.get(clientId)
  if (!live || !c) return
  live.clients.delete(clientId)
  try { c.close() } catch {}
  if (c.awarenessIds.size) awarenessProtocol.removeAwarenessStates(live.awareness, [...c.awarenessIds], 'server')
  // The last one left: what they typed is written now, not after the pause.
  if (!live.clients.size) { if (live.dirty) persist(pageId); else scheduleUnload(live) }
}

export class EpochChanged extends Error { status = 409 }

/**
 * An edit from a browser. Written to the log before this returns, so the answer means it is kept; then passed to everyone else
 * on the page. An edit already held changes nothing and is not logged again.
 */
export function applyEdit(actor: Actor, pageId: string, epoch: string, update: Uint8Array, fromClient?: string) {
  const live = load(pageId)
  if (epoch !== live.epoch) throw new EpochChanged('the shared state of this page was made again')
  // Refused before it touches the page: the browser keeps what was typed and says it is not saved.
  if (update.length > MAX_EDIT_BYTES) throw new OpError(413, 'the edit is too large')
  if (live.bytes + update.length > MAX_STATE_BYTES) {
    live.bytes = Y.encodeStateAsUpdate(live.doc).length
    if (live.bytes + update.length > MAX_STATE_BYTES) throw new OpError(413, 'the page is too large to save')
  }
  const before = Y.encodeStateVector(live.doc)
  Y.applyUpdate(live.doc, update, fromClient ?? 'remote')
  const added = Y.encodeStateAsUpdate(live.doc, before)
  // Something already here, or waiting on an edit not yet received (Yjs keeps it pending inside the doc): nothing new to keep.
  if (added.length <= 2 && !live.doc.store.pendingStructs && !live.doc.store.pendingDs) return { stateVector: b64(Y.encodeStateVector(live.doc)) }
  const row = appendPageEdit({ pageId, epoch, update: Buffer.from(update), userId: actor.userId, at: Date.now() })
  live.lastLogId = row.id
  live.bytes += update.length
  live.dirty = true
  if (!live.authors.size) live.firstDirtyAt = Date.now()
  live.authors.set(actor.userId, actor)
  if (added.length > 2) broadcast(live, added, fromClient)
  schedule(live)
  return { stateVector: b64(Y.encodeStateVector(live.doc)) }
}

/**
 * Cursors: passed on, never stored. Who a cursor belongs to is said by the server, from the account that sent it, and nobody
 * moves or removes a cursor that another connection brought.
 */
export function applyAwareness(actor: Actor, pageId: string, update: Uint8Array, fromClient: string) {
  const live = hub.get(pageId)
  if (live?.clients.get(fromClient)?.userId !== actor.userId) return
  const doc = new Y.Doc()
  const sent = new awarenessProtocol.Awareness(doc)
  try {
    sent.setLocalState(null)
    awarenessProtocol.applyAwarenessUpdate(sent, update, fromClient)
    const taken = new Set([...live.clients.values()].filter((c) => c.id !== fromClient).flatMap((c) => [...c.awarenessIds]))
    const own = [...sent.meta.keys()].filter((id) => id !== sent.clientID && !taken.has(id))
    const user = { name: actor.name, color: cursorColor(actor.userId) }
    const states = new Map(own.flatMap((id) => {
      const state = sent.getStates().get(id)
      return state ? [[id, 'user' in state ? { ...state, user } : state] as const] : []
    }))
    awarenessProtocol.applyAwarenessUpdate(live.awareness, awarenessProtocol.encodeAwarenessUpdate(sent, own, states), fromClient)
  } finally {
    sent.destroy()
    doc.destroy()
  }
}

/** The page's own state now, for tests and the health of a page. */
export function inspect(pageId: string) {
  const live = hub.get(pageId)
  return live ? { epoch: live.epoch, dirty: live.dirty, clients: live.clients.size, blocks: jsonFromDoc(live.doc), title: titleOf(live.doc), failed: live.failed } : null
}

/** Forgets every open page (tests; a restore replaced the archive). Unwritten edits stay in the log on disk. */
export function resetDocs() {
  for (const live of [...hub.values()]) drop(live)
}

/**
 * A restore or a replacing import put other pages in place (`null`: every page): the shared state and the log made before are
 * forgotten, whatever they hold. Each page is made again from its JSON under a new epoch at its next load, so a browser (open,
 * or offline for a week) holding the old epoch is refused with 409 and kept aside; never merged into the restored text.
 * Open lines are closed: their pages reconnect and learn the new epoch. Unwritten edits are not written: the JSON that replaced
 * the page is the truth, and the browsers that typed them still hold them.
 */
export function forgetSharedStates(pageIds: string[] | null) {
  for (const live of [...hub.values()]) if (!pageIds || pageIds.includes(live.pageId)) drop(live)
  const db = getDb()
  db.transaction(() => {
    if (!pageIds) {
      db.delete(schema.pageYupdates).run()
      db.delete(schema.pageYdocs).run()
      return
    }
    // In chunks: a replaced tree can name thousands of pages, and SQLite limits the parameters of one statement.
    for (let i = 0; i < pageIds.length; i += 500) {
      const chunk = pageIds.slice(i, i + 500)
      db.delete(schema.pageYupdates).where(inArray(schema.pageYupdates.pageId, chunk)).run()
      db.delete(schema.pageYdocs).where(inArray(schema.pageYdocs.pageId, chunk)).run()
    }
  })
}
onPagesReplaced(forgetSharedStates)

// A write by any other way (an undo, an agent, a page of an older version) reaches the pages open here.
onAnnounce(() => { for (const live of hub.values()) if (live.db === getDb()) { try { reconcile(live) } catch (e) { console.error(e) } } })
onWriteOut(persistAll)
