/**
 * A page edited together, in the browser: its Yjs document, kept in IndexedDB (y-indexeddb) so it survives a reload, a closed
 * tab and a lost network, and kept in step with the server over plain HTTP (lib/api/routes/sync.ts): Server-Sent Events bring
 * what others typed, a POST takes what was typed here.
 *
 * Nothing typed is lost: every edit is in IndexedDB at once, and on every (re)connection the server says what it holds (its
 * state vector) and this side sends everything it lacks, so a POST lost on the way only means the next connection sends it.
 * An edit counts as saved only when the server has answered for it. If the server made the page's state anew (a new
 * `epoch`), this copy cannot be merged into it: what was typed here and not saved is kept aside (the recovery list in
 * Settings) and the page starts over from the server.
 */
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import { IndexeddbPersistence, clearDocument } from 'y-indexeddb'
import { DOC_FRAGMENT } from '../page-schema'
import { classify, retryDelay } from './retry'
import { announceRestored, clientId, keepAside, reportDoc } from './session'
import { keptCopy } from './kept-page'
import { sawServer, subscribeUpdate, writesAllowed } from './version'
import { errorOf } from '../http'
export type DocPhase = 'loading' | 'ready' | 'offline-new' | 'error'
export interface DocHandle {
  doc: Y.Doc
  awareness: Awareness
  /** Whether there is a state to edit: from this device, or from the server. Before that the editor waits. */
  phase: () => DocPhase
  /** Edits typed here that the server has not answered for. */
  pending: () => boolean
  subscribe: (fn: () => void) => () => void
  /** Sends what is waiting and asks the server to write the page now (before an undo, leaving). */
  flush: () => Promise<void>
  destroy: () => void
}

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const storeKey = (user: string, page: string) => `fb-page:${user}:${page}`
const SEND_MS = 120
const AWARENESS_MS = 250

function epochOf(user: string, page: string) { try { return localStorage.getItem(`${storeKey(user, page)}:epoch`) } catch { return null } }
function setEpoch(user: string, page: string, epoch: string | null) { try { if (epoch) localStorage.setItem(`${storeKey(user, page)}:epoch`, epoch); else localStorage.removeItem(`${storeKey(user, page)}:epoch`) } catch {} }
/** Whether this device typed something the server has not confirmed: survives a reload, so the next visit knows. */
function dirtyMark(user: string, page: string, value?: boolean) {
  const key = `${storeKey(user, page)}:dirty`
  try { if (value === undefined) return localStorage.getItem(key) === '1'; if (value) localStorage.setItem(key, '1'); else localStorage.removeItem(key) } catch {}
  return false
}

export function openDoc(pageId: string, user: { id: string; name: string; color: string }, onReset: () => void, opts: { quiet?: boolean } = {}): DocHandle {
  const doc = new Y.Doc()
  // A closing editor may still be sending its last edits when this tab reopens the same page.
  const connectionId = `${clientId}-${doc.clientID}`
  const awareness = new Awareness(doc)
  const listeners = new Set<() => void>()
  const tell = () => listeners.forEach((l) => l())
  let phase: DocPhase = 'loading'
  let epoch: string | null = epochOf(user.id, pageId)
  let connected = false
  let source: EventSource | null = null
  let waiting: Uint8Array[] = []
  let sending = false
  let attempt = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let delayedWrite: ReturnType<typeof setTimeout> | undefined
  let sendTimer: ReturnType<typeof setTimeout> | undefined
  let awarenessTimer: ReturnType<typeof setTimeout> | undefined
  let changedClients = new Set<number>()
  let destroyed = false
  /** The editor is gone, but what was typed is not saved yet: this goes on alone until it is. */
  let detached = false
  let error: string | undefined
  // A journal acknowledgement cannot clear a failed page write. Only the server can.
  let persistenceFailed = false
  let localReady = false

  const pending = () => waiting.length > 0 || sending
  const report = () => {
    reportDoc(pageId, {
      pending: pending() || (dirtyMark(user.id, pageId) && !connected), offline: !connected,
      error: error ?? (persistenceFailed ? 'persistence' : undefined),
      retry: () => {
        attempt = 0
        if (!connected) connect()
        else if (persistenceFailed && !pending()) void post({ flush: true }).catch(() => {})
        else void send()
      },
    })
    tell()
  }
  const setPhase = (p: DocPhase) => { if (phase !== p) { phase = p; tell() } }

  // This device's copy: what was typed here before, offline or not, is back before anything is shown.
  let idb: IndexeddbPersistence | null = null
  try { idb = new IndexeddbPersistence(storeKey(user.id, pageId), doc) } catch { idb = null }
  const local = idb ? Promise.race([idb.whenSynced.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 1500))]) : Promise.resolve(false)
  void local.then(() => {
    localReady = true
    // Known from an earlier visit (its epoch is known): editable at once, also offline.
    if (epoch && doc.getXmlFragment(DOC_FRAGMENT).length && phase === 'loading') setPhase('ready')
    if (!destroyed) connect()
  })

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin === 'server' || destroyed) return
    // From y-indexeddb while loading: already this device's own, not a new edit.
    if (origin === idb) return
    waiting.push(update)
    dirtyMark(user.id, pageId, true)
    report()
    clearTimeout(sendTimer)
    sendTimer = setTimeout(() => void send(), SEND_MS)
  })

  awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin !== 'local') return
    for (const id of [...added, ...updated, ...removed]) changedClients.add(id)
    awarenessTimer ??= setTimeout(() => { awarenessTimer = undefined; void sendAwareness() }, AWARENESS_MS)
  })

  async function post(body: Record<string, unknown>, keepalive = false) {
    const res = await fetch(`/api/v1/sync/doc/${encodeURIComponent(pageId)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client: connectionId, epoch, ...body }), keepalive })
    if (!res.ok) throw await errorOf(res)
    return res.json()
  }

  async function send(): Promise<void> {
    if (sending || delayedWrite !== undefined || !connected || !epoch || !waiting.length || destroyed) return
    // This page and the server may not write to each other now (an update or a rollback): what is typed waits, here and in IndexedDB.
    if (!writesAllowed()) { report(); return }
    sending = true
    const batch = waiting
    waiting = []
    report()
    try {
      await post({ update: b64(Y.mergeUpdates(batch)) })
      attempt = 0
      error = undefined
      sending = false
      if (!waiting.length) {
        dirtyMark(user.id, pageId, false)
        if (detached) { destroy(); return }
      }
    } catch (e) {
      // Kept, in order, before anything typed since.
      waiting = [...batch, ...waiting]
      sending = false
      const why = classify(e)
      if ((e as { status?: number }).status === 409) { reconnect(); return }
      // Refused for the version: kept; sent when the versions agree (subscribeUpdate below), or by the reloaded page.
      if (why === 'upgrade') return
      if (why !== 'transient') { error = (e as Error).message; return }
      attempt++
      // More typing and reconnects must not bypass the server's Retry-After.
      delayedWrite = setTimeout(() => {
        delayedWrite = undefined
        void send()
      }, retryDelay(attempt, { retryAfter: (e as { retryAfter?: number }).retryAfter }))
      return
    } finally {
      report()
    }
    if (waiting.length) void send()
  }

  async function sendAwareness() {
    if (!connected || !epoch || destroyed) { changedClients.clear(); return }
    const ids = [...changedClients]
    changedClients = new Set()
    try { await post({ awareness: b64(encodeAwarenessUpdate(awareness, ids)) }) } catch { /* cursors are not data: the next move sends them again */ }
  }

  function reconnect() {
    source?.close()
    source = null
    connected = false
    report()
    clearTimeout(retryTimer)
    retryTimer = setTimeout(connect, retryDelay(++attempt))
  }

  /** This device's text of the page, kept aside when it is not what the server holds now (or was not yet sent): never lost, never merged. */
  function keepRestoredCopy(serverUpdate: string) {
    const value = keptCopy(doc, fromB64(serverUpdate), pageId, dirtyMark(user.id, pageId) || waiting.length > 0)
    if (!value) return
    const key = `page:${pageId}:${Date.now()}`
    void keepAside(key, 'page', value)
    announceRestored()
    // Which person's page it was, when the page still exists: for "Restore as a new page" in the recovery list.
    void fetch(`/api/v1/pages/${encodeURIComponent(pageId)}`).then((r) => (r.ok ? r.json() : null)).then((p) => { if (p?.personId) return keepAside(key, 'page', { ...value, personId: p.personId }) }).catch(() => {})
  }

  function connect() {
    if (destroyed || source) return
    const sv = b64(Y.encodeStateVector(doc))
    source = new EventSource(`/api/v1/sync/doc/${encodeURIComponent(pageId)}?client=${encodeURIComponent(connectionId)}&sv=${encodeURIComponent(sv)}`)
    source.addEventListener('init', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { epoch: string; update: string; stateVector: string; failed?: boolean; awareness?: string; server?: { build: string; protocol: number; min: number; max: number } }
      sawServer(data.server ?? null)
      if (epoch && epoch !== data.epoch && (doc.getXmlFragment(DOC_FRAGMENT).length || dirtyMark(user.id, pageId))) {
        // The server's state was made anew (a restore, a replacing import, a rebuilt cache): this copy would not merge. If it differs from
        // what the server now holds, it is kept aside as it is (the recovery list in Settings), and the page starts over from the server.
        keepRestoredCopy(data.update)
        setEpoch(user.id, pageId, null)
        dirtyMark(user.id, pageId, false)
        destroy()
        void clearDocument(storeKey(user.id, pageId)).finally(onReset)
        return
      }
      epoch = data.epoch
      setEpoch(user.id, pageId, epoch)
      Y.applyUpdate(doc, fromB64(data.update), 'server')
      if (data.awareness) applyAwarenessUpdate(awareness, fromB64(data.awareness), 'server')
      persistenceFailed = !!data.failed
      connected = true
      attempt = 0
      error = undefined
      setPhase('ready')
      // Everything the server lacks, typed here at any time (also before a reload, or while the line was down).
      const missing = Y.encodeStateAsUpdate(doc, fromB64(data.stateVector))
      if (missing.length > 2) waiting.push(missing)
      else if (!waiting.length) { dirtyMark(user.id, pageId, false); if (detached) { destroy(); return } }
      // Tell the others who is here.
      if (awareness.getLocalState()) { changedClients.add(doc.clientID); void sendAwareness() }
      report()
      void send()
    })
    source.addEventListener('persistence', (e) => {
      persistenceFailed = JSON.parse((e as MessageEvent).data).failed
      report()
    })
    source.addEventListener('update', (e) => { Y.applyUpdate(doc, fromB64(JSON.parse((e as MessageEvent).data).update), 'server') })
    source.addEventListener('awareness', (e) => { applyAwarenessUpdate(awareness, fromB64(JSON.parse((e as MessageEvent).data).update), 'server') })
    source.addEventListener('error', (e) => {
      // The server said why (a page that is gone, shared editing turned off): not tried again blindly.
      const data = (e as MessageEvent).data
      if (data) { try { error = JSON.parse(data).error } catch {} }
    })
    source.onerror = () => {
      if (destroyed) return
      const wasConnected = connected
      connected = false
      // Cut off, this copy no longer knows who else is here: their cursors and the "editing" chip go until the line is back.
      const others = [...awareness.getStates().keys()].filter((id) => id !== doc.clientID)
      if (others.length) removeAwarenessStates(awareness, others, 'server')
      if (localReady && phase === 'loading') setPhase(epoch ? 'ready' : 'offline-new')
      if (source?.readyState === EventSource.CLOSED || !wasConnected) reconnect()
      else report()
    }
  }

  if (!opts.quiet) awareness.setLocalStateField('user', { name: user.name, color: user.color })
  const offVersion = subscribeUpdate(() => { if (writesAllowed() && !destroyed) void send() })

  function destroy() {
    if (destroyed) return
    destroyed = true
    clearTimeout(retryTimer); clearTimeout(delayedWrite); clearTimeout(sendTimer); clearTimeout(awarenessTimer)
    offVersion()
    // The others stop seeing this cursor at once, not after the half-minute timeout.
    if (connected && epoch) { removeAwarenessStates(awareness, [doc.clientID], 'local'); void post({ awareness: b64(encodeAwarenessUpdate(awareness, [doc.clientID])) }, true).catch(() => {}) }
    // A last try for what waits, also when the tab is closing; the rest is in IndexedDB for the next visit.
    if (waiting.length && connected && epoch) void post({ update: b64(Y.mergeUpdates(waiting)) }, true).catch(() => {})
    source?.close()
    awareness.destroy()
    void idb?.destroy()
    reportDoc(pageId, null)
    doc.destroy()
  }

  /** The editor closes: saved text lets go at once; unsaved text keeps its line open until the server has it. */
  function release() {
    if (destroyed) return
    if (!pending() && !dirtyMark(user.id, pageId)) return destroy()
    detached = true
    if (connected && epoch) { removeAwarenessStates(awareness, [doc.clientID], 'local'); void sendAwareness() }
    void send()
  }

  const handle: DocHandle = {
    doc,
    awareness,
    phase: () => phase,
    pending,
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
    async flush() {
      await send()
      if (connected && epoch && !destroyed) await post({ flush: true }).catch(() => {})
    },
    destroy,
  }
  flushers.add(handle)
  handle.destroy = () => { flushers.delete(handle); release() }
  return handle
}

/**
 * Pages typed on this device whose text the server has not confirmed (the tab was closed offline): opened quietly at the
 * start of the app, they send what they hold when the network allows, then let go.
 */
export function resumeDirtyDocs(user: { id: string; name: string; color: string }) {
  const prefix = `${storeKey(user.id, '')}`
  let keys: string[] = []
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix) && k.endsWith(':dirty')) } catch {}
  for (const k of keys) {
    const pageId = k.slice(prefix.length, -':dirty'.length)
    if (pageId) openDoc(pageId, user, () => {}, { quiet: true }).destroy()
  }
}

const flushers = new Set<DocHandle>()
/** Every open page edited together, written now (before an undo or a rollback reads the archive). */
export async function flushDocs(ms = 4000) {
  await Promise.race([Promise.all([...flushers].map((h) => h.flush())), new Promise((r) => setTimeout(r, ms))])
}
