/**
 * Which version of the app is talking to which: the handshake between a page that is already open and a server that may have
 * been updated (or rolled back) under it. docs/UPDATE-SAFETY.md has the whole story; this file is the policy table.
 *
 *  - `SYNC_PROTOCOL`: the shape of what a page writes (the sync engine's batches, its page edits, the REST bodies it sends).
 *    Raised by one when that shape changes; the server keeps accepting older shapes down to `MIN_CLIENT_PROTOCOL` through
 *    the upgraders in lib/sync-server/compat.ts.
 *  - `OUTBOX_SCHEMA`: the shape of a change kept in the browser's outbox (lib/sync/outbox-schema.ts migrates older ones).
 *  - `BUILD`: this build, baked in at build time (next.config.ts). The same protocol with another build is a newer app with
 *    nothing incompatible: the page is told a new version is available, and goes on.
 *
 * History: 1 = the sync engine as first released (no version headers; a page sends none). 2 = version headers, deletes carry
 * what the page saw of the record (`seen`), page and person deletes through the outbox.
 */
// 3 = queued contact and photo fields, page metadata and checked relationship edits.
export const SYNC_PROTOCOL = 3
export const MIN_CLIENT_PROTOCOL = 1
export const OUTBOX_SCHEMA = 2
/**
 * How a tab keeps what it holds beside the outbox: page copies, their marks, drafts. Told to the other tabs of this browser, never
 * stored: one that hears a higher number than its own writes nothing more until it is reloaded. Until 1.12 that number was the
 * outbox's (2), and 1.12 stops at a higher one, so raising this stops its tabs without touching the outbox. The stored number
 * must not go up for that: after a return to 1.12 everything that waits would be left alone there, never sent.
 * 3 = a page copy is confirmed and emptied in one step (page-store.ts), and `:owed` beside `:dirty`.
 */
export const TAB_FORMAT = 3

/** Set by next.config.ts for both the browser and the server; the version alone when built some other way (the tests). */
export const BUILD = process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD || 'dev'

export const CLIENT_HEADER = 'x-folkbranch-client'
export const SERVER_HEADER = 'x-folkbranch-server'
/** On the answer to a write: the id of the history entry it wrote, so a page can offer Undo for exactly that change. */
export const HISTORY_HEADER = 'x-folkbranch-history'

export interface Side { build: string; protocol: number }
export interface ServerSide extends Side { min: number; max: number }

export const SERVER: ServerSide = { build: BUILD, protocol: SYNC_PROTOCOL, min: MIN_CLIENT_PROTOCOL, max: SYNC_PROTOCOL }

/** `build/protocol` for the client header; `build/protocol/min/max` for the server's. */
export const clientHeader = (s: Side = { build: BUILD, protocol: SYNC_PROTOCOL }) => `${s.build}/${s.protocol}`
export const serverHeader = (s: ServerSide = SERVER) => `${s.build}/${s.protocol}/${s.min}/${s.max}`

/** A page that sends no header is one built before the handshake: protocol 1. */
export function parseClient(value: string | null | undefined): Side {
  const m = /^([^/]{1,80})\/(\d{1,4})$/.exec(value?.trim() ?? '')
  return m ? { build: m[1], protocol: Number(m[2]) } : { build: '', protocol: 1 }
}
export function parseServer(value: string | null | undefined): ServerSide | null {
  const m = /^([^/]{1,80})\/(\d{1,4})\/(\d{1,4})\/(\d{1,4})$/.exec(value?.trim() ?? '')
  return m ? { build: m[1], protocol: Number(m[2]), min: Number(m[3]), max: Number(m[4]) } : null
}

/**
 * What a server does with a page:
 *  - `current`: the same app.
 *  - `update-available`: an older build, or an older protocol the server still accepts. Served; told to reload when it can.
 *  - `client-too-old`: older than the server accepts. Reads are served; every write is refused (426) and never applied.
 *  - `server-too-old`: the page is newer than the server (a rollback, or two versions running during a deploy). Writes are
 *    refused (426) so a newer page never writes into an older schema; the page keeps them and waits.
 */
export type Skew = 'current' | 'update-available' | 'client-too-old' | 'server-too-old'

export function skew(client: Side, server: ServerSide = SERVER): Skew {
  if (client.protocol > server.max) return 'server-too-old'
  if (client.protocol < server.min) return 'client-too-old'
  if (client.protocol < server.protocol) return 'update-available'
  // A page with no build (made before the handshake) or another build of the same protocol.
  if (client.build && client.build !== server.build) return 'update-available'
  return 'current'
}

/** Whether a request may write. Reads are served in every case. */
export const mayWrite = (s: Skew) => s === 'current' || s === 'update-available'

/** The body of the 426 a refused write gets. */
export const refusal = (s: Skew, server: ServerSide = SERVER) => ({
  error: s === 'client-too-old' ? 'this page is from an older version of the app: reload it' : 'the server runs an older version of the app than this page',
  reason: s,
  serverBuild: server.build,
  serverProtocol: server.protocol,
  reloadHint: s === 'client-too-old',
})
