/**
 * What the outbox (lib/sync/index.ts) and the pages edited together (lib/sync/doc-provider.ts) share in this tab: its id, the
 * pages being edited and what each reports, the listeners of the one indicator, and the running engine. Its own file so
 * the two can use it without importing each other.
 */
import type { SyncEngine, SyncStatus } from './engine'
import { timeLimit } from '../util/time-limit'
import { indexedStore } from './store'

/** This tab, for the server's logs and for telling its own page edits from others'. */
export const clientId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 18) : Math.random().toString(36).slice(2, 14)

/** A page edited together, as the indicator counts it. */
/** `kept`: whether this browser holds what waits, so that the tab may be closed. */
export interface DocState { pending: boolean; offline: boolean; kept: boolean; /** Whether what was typed is on the disk; waits for it a while. */ stored: () => Promise<boolean>; error?: string; /** `asked`: by the person, or the line is known to be back; otherwise only a look at the window. */ retry: (asked?: boolean) => void }

export type ShownStatus = SyncStatus & { docs: number }

export const session = {
  engine: null as SyncEngine | null,
  /** Whose outbox that is. */
  user: '',
  docs: new Map<string, DocState>(),
  listeners: new Set<() => void>(),
  version: 0,
  /** The status last computed, until something changes. */
  current: null as ShownStatus | null,
}

export const bump = () => { session.version++; session.current = null; session.listeners.forEach((l) => l()) }

/** `opening`: one opening of a page, not the page: closed with text on its way and opened again, it is here twice. */
export function reportDoc(opening: string, state: DocState | null) {
  if (state) session.docs.set(opening, state)
  else session.docs.delete(opening)
  bump()
}

/**
 * Keeps a copy in this account's recovery list; resolves to whether it is on the disk. Only then may what it was made from go.
 * Also before the outbox has started, or with another account's running.
 */
export async function keepAside(user: string, key: string, reason: string, value: unknown): Promise<boolean> {
  if (session.engine && session.user === user) return session.engine.keepAside(key, reason, value)
  return indexedStore(`folkbranch-sync:${user}`).put('recovery', key, { reason, value, at: Date.now() })
}
/** What this account's recovery list holds, on the disk or in this tab. */
export const listAside = (user: string): Promise<{ key: string; value: unknown; unkept?: boolean }[]> =>
  (session.engine && session.user === user ? session.engine.recovery() : indexedStore(`folkbranch-sync:${user}`).all('recovery'))

/** Takes an entry away whose words are in another one now. */
export const dropAside = async (user: string, key: string) =>
  void (session.engine && session.user === user ? await session.engine.clearRecovery(key) : await indexedStore(`folkbranch-sync:${user}`).delete('recovery', key))

/** Why something typed here was kept aside: the archive was restored or replaced meanwhile, or its page was deleted. */
export type KeptWhy = 'restored' | 'deleted'
const restoredListeners = new Set<(why: KeptWhy) => void>()
/** Called when something typed here was kept aside because what it belonged to is no longer on the server. */
export function onRestored(fn: (why: KeptWhy) => void) { restoredListeners.add(fn); return () => { restoredListeners.delete(fn) } }
export function announceRestored(why: KeptWhy = 'restored') { restoredListeners.forEach((f) => { try { f(why) } catch {} }) }

/** The archive this account's browser last heard from (lib/sync/index.ts): it changes with a restore or a replacing import. */
export function archiveHeard(user: string) { try { return localStorage.getItem(`folkbranch-sync-epoch:${user}`) } catch { return null } }

/** How long a store that does not answer is waited for before the page goes on without it. */
const STORE_MS = 10_000
/** Whether the store said yes in time: a refusal, an error and silence are all "no". */
export function within(answer: Promise<boolean>): Promise<boolean>
export function within<T>(answer: Promise<T>, no: T): Promise<T>
export function within<T>(answer: Promise<T>, no = false as T): Promise<T> {
  return new Promise((done) => {
    const timer = setTimeout(() => done(no), STORE_MS)
    void answer.catch(() => no).then((value) => { clearTimeout(timer); done(value) })
  })
}

/** The archive the server holds now, and whether it edits pages together. Null when what answers is not Folkbranch, or not now: its 404 then says nothing of a page. */
export async function serverNow(): Promise<{ epoch: string; collab: boolean } | null> {
  try {
    const res = await fetch('/api/v1/sync/config', { signal: timeLimit() })
    const config = res.ok ? await res.json() : null
    return typeof config?.epoch === 'string' ? { epoch: config.epoch, collab: config.collab === true } : null
  } catch { return null }
}
