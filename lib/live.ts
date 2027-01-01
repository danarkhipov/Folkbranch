import type { ChangeKind } from './live-kinds'
import { perProcess } from './util/per-process'

/**
 * Tells open pages that the archive changed and who else is here. One process serves everyone, so a
 * plain list is enough. Messages carry no names of relatives: each page fetches what it may see by itself.
 */
export interface LiveClient {
  id: string
  userId: string
  name: string
  focusId: string | null
  /** Whether this client may know that someone looks at a card. */
  canSee: (personId: string) => boolean
  /** Whether this client may know the other accounts by name (a reader may not: lib/ops/privacy.ts, accountName). */
  seesAccounts: boolean
  send: (text: string) => void
  close: () => void
}

const MAX_CLIENTS = 300
/** Live lines one account may hold open at once (a hidden tab closes its own). The oldest is closed when a new one opens: one account cannot fill every place. */
export const MAX_PER_ACCOUNT = 6
const PING_MS = 25_000
const CHANGE_MS = 400
const PRESENCE_MS = 200

const hub = ((globalThis as unknown as { __familyLive?: { clients: Set<LiveClient>; ping?: NodeJS.Timeout; change?: NodeJS.Timeout; kinds?: Set<ChangeKind>; presence?: NodeJS.Timeout } }).__familyLive ??= { clients: new Set() })

const message = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

function sendAll(text: (c: LiveClient) => string) {
  for (const c of hub.clients) {
    try {
      c.send(text(c))
    } catch {
      leave(c)
    }
  }
}

/** Later, and once: after a restart every page comes back within seconds, and each arrival concerns all the others. */
function sendPresence() {
  if (!hub.clients.size || hub.presence) return
  hub.presence = setTimeout(() => {
    hub.presence = undefined
    const forUser = new Map<string, string>()
    sendAll((c) => {
      const ready = forUser.get(c.userId)
      if (ready) return ready
      const people = new Map<string, { id: string; name: string; focusId: string | null }>()
      // Without names there is nothing to say: who else is here is a line of names and first letters.
      if (c.seesAccounts) for (const o of hub.clients) {
        if (o.userId === c.userId) continue
        const seen = o.focusId && c.canSee(o.focusId) ? o.focusId : null
        if (!people.has(o.userId) || seen) people.set(o.userId, { id: o.userId, name: o.name, focusId: seen })
      }
      const text = message('presence', [...people.values()])
      forUser.set(c.userId, text)
      return text
    })
  }, PRESENCE_MS).unref()
}

/** Whether no more lines can open for this account: every place is taken, and none of them is its own to give up. */
export const isFull = (userId?: string) => hub.clients.size >= MAX_CLIENTS && !(userId && [...hub.clients].some((c) => c.userId === userId))

/** Headers of every live line (this one and the pages'): no cache, no transformation, and no buffering by nginx or a CDN. */
export const STREAM_HEADERS = { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } as const

/** Ends every open line, so a server told to stop is not held up by pages left open; they reconnect by themselves. */
export function closeAll() {
  for (const c of [...hub.clients]) { try { c.close() } catch {} }
}

export function join(client: LiveClient, graphTag?: string | null) {
  // Past the account's share, the oldest of its lines is told and closed; that page comes back later, not at once (lib/use-live.ts).
  const own = [...hub.clients].filter((c) => c.userId === client.userId)
  for (const old of own.slice(0, Math.max(0, own.length - MAX_PER_ACCOUNT + 1))) {
    try { old.send(message('bye', { reason: 'too-many' })) } catch {}
    leave(old)
  }
  hub.clients.add(client)
  hub.ping ??= setInterval(() => sendAll(() => message('ping', {})), PING_MS).unref()
  client.send(message('hello', { id: client.id, graphTag }))
  sendPresence()
}

export function leave(client: LiveClient) {
  if (!hub.clients.delete(client)) return
  client.close()
  if (!hub.clients.size && hub.ping) {
    clearInterval(hub.ping)
    hub.ping = undefined
  }
  sendPresence()
}

export function setFocus(userId: string, clientId: string, focusId: string | null) {
  for (const c of hub.clients) if (c.id === clientId && c.userId === userId && c.focusId !== focusId) {
    c.focusId = focusId
    sendPresence()
  }
}

// Registered by the routes and called by the server's start too (a stop, the daily copy): one set of each for the process.
const registry = perProcess('live', () => ({
  revoked: new Set<(userId: string) => void>(),
  writers: new Set<(again: boolean, only?: string) => void>(),
  replaced: new Set<(pageIds: string[] | null) => void>(),
  announced: new Set<() => void>(),
  announcing: false,
}))

export function onAccessRevoked(fn: (userId: string) => void) { registry.revoked.add(fn); return () => { registry.revoked.delete(fn) } }
/** A fresh connection will go through the new role check. */
export function revokeLiveAccess(userId: string) {
  for (const fn of registry.revoked) fn(userId)
  for (const c of hub.clients) if (c.userId === userId) leave(c)
}

/** Work kept in memory that belongs in the archive (pages edited together) registers here, to be written before a copy is made or the server stops. */
export function onWriteOut(fn: (again: boolean, only?: string) => void) { registry.writers.add(fn); return () => { registry.writers.delete(fn) } }
/** Writes out what is held in memory: called before an export, a copy of the database, and a stop. Never throws. Not `again`: what was refused and is still the same is left. */
export function writeOut(again = true, only?: string) { registry.writers.forEach((f) => { try { f(again, only) } catch (e) { console.error(e) } }) }

/** Something that holds a state of pages (the shared editing state) registers here to forget it when pages are replaced. */
export function onPagesReplaced(fn: (pageIds: string[] | null) => void) { registry.replaced.add(fn); return () => { registry.replaced.delete(fn) } }
/** A restore or a replacing import put other pages where these were (all of them when `null`): what is held about them is out of date, and must not be merged back. */
export function pagesReplaced(pageIds: string[] | null) { registry.replaced.forEach((f) => { try { f(pageIds) } catch (e) { console.error(e) } }) }

/** Called once after the writes of the current step are committed (pages edited together use it: lib/sync-server/doc-store.ts). */
export function onAnnounce(fn: () => void) { registry.announced.add(fn); return () => { registry.announced.delete(fn) } }

/**
 * After a commit. A burst of writes, such as an import, reaches the pages as one message with the kinds of all of them.
 * An empty list means "something changed": every page reads everything again.
 */
export function announceChange(kind: ChangeKind | readonly ChangeKind[]) {
  if (registry.announced.size && !registry.announcing) {
    registry.announcing = true
    // After the transaction this step is part of has ended, never inside it.
    queueMicrotask(() => { registry.announcing = false; registry.announced.forEach((f) => { try { f() } catch (e) { console.error(e) } }) })
  }
  if (!hub.clients.size) return
  const kinds = typeof kind === 'string' ? [kind] : kind
  // "Everything" swallows whatever else is waiting with it.
  const all = !kinds.length || (hub.change !== undefined && !hub.kinds?.size)
  hub.kinds ??= new Set()
  if (all) hub.kinds.clear()
  else kinds.forEach((k) => hub.kinds!.add(k))
  if (hub.change) return
  hub.change = setTimeout(() => {
    hub.change = undefined
    const sent = [...(hub.kinds ?? [])]
    hub.kinds = undefined
    // A page of an older version ignores the data and reads again what it always did.
    sendAll(() => message('change', { kinds: sent }))
  }, CHANGE_MS).unref()
}
