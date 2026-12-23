/**
 * What the outbox (lib/sync/index.ts) and the pages edited together (lib/sync/doc-provider.ts) share in this tab: its id, the
 * pages being edited and what each reports, the listeners of the one indicator, and the running engine. Its own file so
 * the two can use it without importing each other.
 */
import type { SyncEngine, SyncStatus } from './engine'

/** This tab, for the server's logs and for telling its own page edits from others'. */
export const clientId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 18) : Math.random().toString(36).slice(2, 14)

/** A page edited together, as the indicator counts it. */
export interface DocState { pending: boolean; offline: boolean; error?: string; retry: () => void }

export type ShownStatus = SyncStatus & { docs: number }

export const session = {
  engine: null as SyncEngine | null,
  docs: new Map<string, DocState>(),
  listeners: new Set<() => void>(),
  version: 0,
  /** The status last computed, until something changes. */
  current: null as ShownStatus | null,
}

export const bump = () => { session.version++; session.current = null; session.listeners.forEach((l) => l()) }

export function reportDoc(pageId: string, state: DocState | null) {
  if (state) session.docs.set(pageId, state)
  else session.docs.delete(pageId)
  bump()
}

/** Keeps a copy aside in the recovery list (nothing when no account is signed in on this tab). */
export function keepAside(key: string, reason: string, value: unknown) {
  return session.engine?.keepAside(key, reason, value)
}

const restoredListeners = new Set<() => void>()
/** Called when something typed here was kept aside because the archive (or a page) was restored or replaced meanwhile. */
export function onRestored(fn: () => void) { restoredListeners.add(fn); return () => { restoredListeners.delete(fn) } }
export function announceRestored() { restoredListeners.forEach((f) => { try { f() } catch {} }) }
