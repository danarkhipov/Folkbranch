/**
 * The app's one way to save: `sync.mutate` for a change to a card, a relationship line, a relation or the chart, `sync.document`
 * for a page edited together, `sync.status` for what the one indicator shows. Started once per account by the app
 * (`startSync`), and never throws into the page.
 *
 * The rules are in lib/sync/engine.ts (the outbox), lib/sync/retry.ts (when to try again) and lib/sync/doc-provider.ts (pages).
 * docs/ARCHITECTURE-SYNC.md tells why.
 */
import { activeApiTransport } from '../api-transport'
import { announceRebase, draftPages } from '../autosave'
import { createSyncEngine, type Mutation, type PushResult, type SyncEngine, type Transport } from './engine'
import { announceRestored, archiveHeard, bump, clientId, onRestored, reportDoc, session, type DocState, type ShownStatus } from './session'
import { isRestarting, subscribeRestarting } from './restarting'

import { pruneDocs, storeKey, typedPages, unknownPages } from './page-cache'
import { emptySaved } from './page-store'
import { indexedStore } from './store'
import { announceSchema, prepareOutbox } from './outbox-schema'
import { reloadSafely, serverRunsThis, setUpdateState, subscribeUpdate, watchVersion, writesAllowed } from './version'
import { errorOf } from '../http'
import { newId } from '../util/id'
import { timeLimit } from '../util/time-limit'
import { archiveTouched } from '../view-undo'
let engine: SyncEngine | null = null
/** Changes the server applied a moment ago: still shown on top until a graph read after them arrives. */
let applied: { m: Mutation; at: number }[] = []
let user = ''
const resultListeners = new Set<(m: Mutation, r: PushResult) => void>()
const { docs, listeners: changeListeners } = session
export { clientId, reportDoc }
export type { DocState }

/** The archive's epoch this account's browser last heard from the server: sent with the outbox, so a restore or a replacing import is noticed (docs/ARCHITECTURE-SYNC.md). */
const epochKey = () => `folkbranch-sync-epoch:${user}`
const heardEpoch = () => archiveHeard(user)
function hearEpoch(epoch: string) { try { localStorage.setItem(epochKey(), epoch) } catch {} }
/** Asks the server for its epoch and keeps it. Only when nothing waits that was made against an older one. */
async function learnEpoch() {
  try {
    const res = await fetch('/api/v1/sync/config', { signal: timeLimit() })
    if (res.ok) { const epoch = (await res.json()).epoch; if (typeof epoch === 'string') hearEpoch(epoch) }
  } catch { /* offline: the next push or start learns it */ }
}

const transport: Transport = {
  async push(mutations, signal) {
    const epoch = heardEpoch()
    const res = await fetch('/api/v1/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, ...(epoch ? { epoch } : {}), mutations: mutations.map(({ id, entity, op, key, payload, tempId }) => ({ id, entity, op, key, payload, ...(tempId ? { tempId } : {}) })) }),
      signal,
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      throw Object.assign(await errorOf(res, body), { code: body?.code })
    }
    const body = await res.json()
    // The first answer tells this browser which archive it is talking to.
    if (!epoch && typeof body.epoch === 'string') hearEpoch(body.epoch)
    return body.results as PushResult[]
  },
}

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false
const kick = (asked = true) => { engine?.flush(); docs.forEach((d) => d.retry(asked)) }

/** Starts the outbox of this account (and sends what an earlier visit left). Another account on the same device has its own. */
export function startSync(userId: string) {
  // The demo has a separate local database and must never send its outbox to the server.
  if (activeApiTransport()) return
  if (engine && user === userId) return engine
  engine?.stop()
  applied = []
  answers.clear()
  user = userId
  watchVersion()
  const store = indexedStore(`folkbranch-sync:${userId}`)
  engine = createSyncEngine({ transport, store, user: userId, online, canSend: writesAllowed, onRestored: () => { void learnEpoch().then(() => announceRestored()) }, prepare: () => prepareOutbox(store, `folkbranch-outbox:${userId}`), onResult: (m, r) => {
    if (r.status === 'applied' || r.status === 'duplicate') { applied.push({ m, at: Date.now() }); applied = applied.filter((x) => Date.now() - x.at < 60_000) }
    if (m.entity === 'page' && m.op === 'meta' && r.status === 'applied') {
      announceRebase(String(m.payload.id), r.result, (m.payload.patch as { title?: string }).title)
    }
    resultListeners.forEach((f) => f(m, r))
  } })
  session.engine = engine
  session.user = userId
  engine.subscribe(bump)
  void engine.start().then(() => { if (engine && !engine.all().length) return learnEpoch(); return undefined })
  if (typeof window !== 'undefined' && !listening) {
    listening = true
    // Another tab of a newer version already moved this outbox on: this one stops writing until it is reloaded.
    announceSchema(userId, () => setUpdateState('newer-tab'), serverRunsThis)
    // The versions agree again (the server was updated after a rollback): what waited goes now.
    subscribeUpdate(() => { bump(); if (writesAllowed()) kick() })
    // The server is back after a restart: what waited goes now, without waiting for the next pause of the retry.
    let wasRestarting = false
    subscribeRestarting(() => {
      const now = isRestarting(); bump()
      // A restore restarts the server: a page with nothing waiting adopts the archive's new epoch, so its next change is not taken for one made against the old archive.
      if (wasRestarting && !now) { if (engine && !engine.all().length) void learnEpoch(); kick() }
      wasRestarting = now
    })
    window.addEventListener('online', () => { bump(); kick() })
    window.addEventListener('offline', bump)
    window.addEventListener('online', () => moveGoneDrafts(user))
    window.addEventListener('focus', () => kick(false))
    // What waits and this browser would not keep goes with the tab: asked before it does.
    window.addEventListener('beforeunload', (e) => { const s = status(); if (s.pending && !s.durable) e.preventDefault() })
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(false) })
  }
  bump()
  // Pages typed offline and closed before they were saved: their text is sent now (Yjs loads only when there are such pages).
  const resume = (pages: string[]) => { if (pages.length) void import('./doc-provider').then((m) => m.resumeDirtyDocs({ id: userId, name: '', color: '' }, pages)) }
  resume(typedPages(userId))
  void unknownPages(userId).then(resume).catch(() => {})
  moveGoneDrafts(userId)
  // Copies of pages nobody has opened for long, all on the server, go.
  void pruneDocs(userId).catch(() => {})
  return engine
}
let listening = false
/** Drafts of pages edited alone whose page is gone, of this version and earlier ones: nobody could open the page to be offered them. */
const moveGoneDrafts = (userId: string) => { if (draftPages(userId).length) void import('./gone-drafts').then((m) => m.keepGoneDrafts(userId)).catch(() => {}) }

export interface WriteAnswer { status: 'applied' | 'queued' | 'refused'; result?: unknown; error?: string; httpStatus?: number; historyId?: string | null; overwrote?: PushResult['overwrote'] }

/** How long a screen waits for the answer to a change it made before it lets the outbox carry it on alone. */
const WAIT_MS = 8000

/**
 * Makes a change: kept on this device at once, sent in order, applied once. Resolves with the server's answer when it comes
 * within a few seconds (`applied`, or `refused` with the reason, which the screen shows: such a change is not kept); offline or
 * slow, `queued`: the outbox goes on with it and the indicator says so.
 */
async function mutate(entity: string, op: string, payload: Record<string, unknown>, opts: { key: string; tempId?: string; wait?: number; onKept?: (id: string) => void }): Promise<WriteAnswer> {
  archiveTouched()
  const local = activeApiTransport()
  if (local) {
    // The browser worker owns the database; no request or outbox reaches the host.
    const id = crypto.randomUUID()
    const answer: Promise<PushResult> = local('local-sync', { method: 'POST', json: { entity, op, payload } })
      .then((value) => ({ id, status: 'applied' as const, ...(value as { result?: unknown; historyId?: string | null }) }))
      .catch((error: unknown) => ({ id, status: 'rejected' as const, error: error instanceof Error ? error.message : String(error), httpStatus: (error as { status?: number } | null)?.status }))
    answers.set(id, answer)
    opts.onKept?.(id)
    const result = await answer
    if (result.status !== 'applied') return { status: 'refused', error: result.error, httpStatus: result.httpStatus }
    return { status: 'applied', result: result.result, historyId: result.historyId }
  }
  const e = engine
  if (!e) return { status: 'refused', error: 'not signed in' }
  const wait = online() ? opts.wait ?? WAIT_MS : 0
  const { id, saved } = await e.mutate(entity, op, payload, { key: opts.key, tempId: opts.tempId, ...(wait ? { waitMs: wait } : {}) })
  answers.set(id, saved)
  opts.onKept?.(id)
  if (!wait) return { status: 'queued' }
  const r = await Promise.race([saved, new Promise<null>((res) => setTimeout(() => res(null), wait))])
  if (!r) return { status: 'queued' }
  if (r.status === 'applied' || r.status === 'duplicate') return { status: 'applied', result: r.result, historyId: r.historyId, overwrote: r.overwrote }
  if (e.all().some((m) => m.id === r.id)) return { status: 'queued' }
  return { status: 'refused', error: r.error, httpStatus: r.httpStatus }
}

/** The server's answer to each change made in this tab, for an Undo pressed before or after it came. */
const answers = new Map<string, Promise<PushResult>>()

/**
 * Takes back exactly one change: one the server has not seen is dropped from the outbox (nothing is sent); one on its way or
 * applied is undone through its own history entry once the answer is in. Never another change's entry.
 */
async function undo(id: string, undoEntry: (historyId: string) => Promise<unknown>) {
  if (await engine?.cancel(id)) return 'cancelled' as const
  const r = await answers.get(id)
  if (!r || (r.status !== 'applied' && r.status !== 'duplicate') || !r.historyId) return 'nothing' as const
  await undoEntry(r.historyId)
  return 'undone' as const
}

const IDLE: ShownStatus = { phase: 'idle', pending: 0, held: 0, lastSavedAt: null, durable: true, docs: 0 }

/** What the indicator shows: the outbox and the pages edited together, as one. */
function status(): ShownStatus {
  if (session.current) return session.current
  const base = engine?.status() ?? IDLE
  const waiting = [...docs.values()].filter((d) => d.pending)
  const failed = [...docs.values()].find((d) => d.error)
  let phase = base.phase
  if (failed && (phase === 'idle' || phase === 'saving' || phase === 'offline')) phase = 'error'
  else if (waiting.length && phase === 'idle') phase = online() && !waiting.some((d) => d.offline) ? 'saving' : 'offline'
  else if (phase === 'saving' && !online()) phase = 'offline'
  session.current = { ...base, durable: base.durable && waiting.every((d) => d.kept), phase, pending: base.pending + waiting.length, docs: waiting.length }
  return session.current
}

export const sync = {
  archiveHeard,
  // An unfinished field is a recovery copy, never an instruction to submit incomplete text.
  fieldDraft(label: string, text: string, contact: boolean) {
    const owner = engine
    const key = 'field:' + newId()
    const save = (value: string) => owner?.keepAside(key, 'field', { label, text: value, entity: contact ? 'contact' : 'field' })
    void save(text)
    return { save, clear: () => owner?.clearRecovery(key) }
  },
  mutate,
  undo,
  status: { get: status, subscribe: (fn: () => void) => { changeListeners.add(fn); return () => { changeListeners.delete(fn) } }, version: () => session.version },
  /** What is not on the server yet, for the screen to show over what the server sent. */
  pending: () => engine?.pending() ?? [],
  /** What to show over a graph read at `readAt`: what is still on its way, and what the server applied after that read. */
  shown: (readAt: number) => [...applied.filter((x) => x.at >= readAt).map((x) => x.m), ...(engine?.pending() ?? [])],
  held: () => engine?.held() ?? [],
  /** How many changes have not reached the server, whether this browser keeps them when the page is left, and how many open pages hold text it would not. */
  async unsent() {
    await engine?.start()
    // On its way to a slow disk is not kept either: whoever asks is about to leave.
    const kept = await Promise.all([...docs.values()].map(async (d) => !d.pending || (d.kept && await d.stored())))
    return { count: engine?.all().length ?? 0, durable: engine?.status().durable ?? true, unkeptPages: kept.filter((k) => !k).length }
  },
  /** The stores of this account's pages whose text the server has not confirmed (lib/sync/page-cache.ts). */
  unsentPages: (userId: string) => typedPages(userId).map((page) => storeKey(userId, page)),
  /** Resolves once the words of every open page are on this device's disk, however slow it is. */
  stored: () => Promise.all([...docs.values()].map((d) => d.stored())),
  /** Empties a page's store, unless a word in it is not on the server or it cannot be read: then false, and it stays. */
  emptySaved,
  retry: (id?: string, opts?: { force?: boolean }) => { void engine?.retry(id, opts); docs.forEach((d) => d.retry(true)) },
  discard: (id: string) => engine?.discard(id),
  recovery: () => engine?.recovery() ?? Promise.resolve([]),
  clearRecovery: (key: string) => engine?.clearRecovery(key),
  /** Everything not on the server, and everything kept aside, as one file the person can save. */
  async exportAll() {
    const waiting = engine?.all().filter(m => m.entity !== 'contact') ?? []
    const keptAside = (await (engine?.recovery() ?? Promise.resolve([]))).filter(k => (k.value.value as Mutation | undefined)?.entity !== 'contact')
    return { exportedAt: new Date().toISOString(), user, waiting, keptAside }
  },
  /** Called with the server's answer to each change (to say who else changed a field, and to refresh what it touched). */
  /** Called when what this browser had not saved was kept aside because the archive was restored or replaced meanwhile. */
  onRestored,
  onResult(fn: (m: Mutation, r: PushResult) => void) { resultListeners.add(fn); return () => { resultListeners.delete(fn) } },
}

/** Before something reads the archive as it is (an undo, a restore): what the outbox holds goes first, for at most `ms`. */
export async function settledSync(ms = 4000) {
  if (!online()) return
  await Promise.all([engine?.settled(ms), docs.size ? import('./doc-provider').then((m) => m.flushDocs(ms)) : undefined])
}

/** Reloads into the new version once what waits is sent and open pages are written (what is not, stays on this device). */
export const reloadNow = () => reloadSafely(() => settledSync(4000))

/** A name for a record made on this device before the server has seen it. */
export const tempId = () => `tmp_${Math.random().toString(36).slice(2, 12)}`
