/**
 * What an open page knows about the server it talks to, and what it does when the server was updated or rolled back under it
 * (docs/UPDATE-SAFETY.md). One store, read by the banner (components/update-banner.tsx) and the outbox:
 *
 *  - every request to /api carries this build and protocol (X-Folkbranch-Client), and every answer says the server's
 *    (X-Folkbranch-Server): a deploy is seen at the first request after it, and on focus (GET /api/version, which writes nothing);
 *  - a 426 says this page may not write: too old (reload) or newer than the server (wait). The outbox keeps every change;
 *  - a lazy file that did not load is caught here, and the server is asked which build it runs: only another build makes the
 *    page offer a reload; the same one, or no answer, is a bad line and the window that asked shows its own retry;
 *  - `reloadSafely` sends what waits and writes open pages first, then reloads, never while the server does not answer (the
 *    page on the screen is worth more than a "no connection" one); what could not be sent is in IndexedDB anyway.
 */
import { serverUp } from '../http'
import { reportServer } from './restarting'
import { BUILD, CLIENT_HEADER, clientHeader, parseServer, SERVER_HEADER, skew, SYNC_PROTOCOL, type ServerSide, type Skew } from './protocol'

/**
 * `stale`: a file of this page's build could not be loaded and the server runs another build. `newer-tab`: another tab of this browser
 * already moved the outbox to a newer schema; this one must not touch it.
 */
export type UpdateState = Skew | 'stale' | 'newer-tab'

let state: UpdateState = 'current'
let server: ServerSide | null = null
let dismissed = false
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())

export const updateState = () => state
export const serverSeen = () => server
export const subscribeUpdate = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
/** "Later": the calm notice goes away until the next deploy is seen. */
export const dismissUpdate = () => { dismissed = true; tell() }
export const updateDismissed = () => dismissed

/** How serious each state is. A page that must reload stays so until it does; a rollback ends when the server is updated again. */
const RANK: Record<UpdateState, number> = { current: 0, 'update-available': 1, stale: 2, 'server-too-old': 3, 'client-too-old': 4, 'newer-tab': 4 }
const STICKY = new Set<UpdateState>(['stale', 'client-too-old', 'newer-tab'])

export function setUpdateState(next: UpdateState, force = false) {
  if (next === state) return
  if (!force && STICKY.has(state) && RANK[next] <= RANK[state]) return
  // A newer build, once seen, stays known until this page reloads (an answer from the old one during a rolling deploy changes nothing).
  if (!force && next === 'current' && state === 'update-available') return
  if (next !== 'current' && next !== state) dismissed = false
  state = next
  tell()
}

/** Learned the server's version from an answer, a stream or /api/version. */
export function sawServer(s: ServerSide | null) {
  if (!s) return
  const known = server
  server = s
  const now = skew({ build: BUILD, protocol: SYNC_PROTOCOL }, s)
  // Back in step after a rollback ended: writes may go again.
  if (state === 'server-too-old' && now !== 'server-too-old') { setUpdateState(now === 'current' ? 'current' : 'update-available', true); return }
  if (now !== 'current' || (known && known.build !== s.build)) setUpdateState(now)
}

/** What a 426 answer means for this page. */
export function sawRefusal(body: { reason?: string } | null) {
  if (body?.reason === 'client-too-old' || body?.reason === 'server-too-old') setUpdateState(body.reason)
}

/** Whether this page may send writes now (the outbox and page edits wait otherwise, keeping everything). */
export const writesAllowed = () => state !== 'client-too-old' && state !== 'server-too-old' && state !== 'newer-tab'

const CHUNK = /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Failed to find Server Action/i
/** An error that means a file of this build did not load. The file may be gone (an update) or the line bad: `checkNewBuild` tells. */
export const isStaleChunk = (e: unknown) => CHUNK.test(String((e as Error)?.message ?? e)) || (e as Error)?.name === 'ChunkLoadError'

/** How often a server that does not answer is asked again which version it runs, ms. */
const ASK_AGAIN_MS = 3000
/**
 * Whether the server runs this build now: asked anew, for what was heard before may be from before a rollback. Until it
 * answers (it restarts, there is no line) nothing is known, so nothing is resolved, and the question is put again.
 */
export async function serverRunsThis(): Promise<boolean> {
  for (;;) {
    try {
      const r = await (plainFetch ?? fetch)('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
      const v = r.ok ? await r.json() as { build?: string } : null
      if (v?.build) return v.build === BUILD
    } catch { /* not now */ }
    await new Promise((again) => setTimeout(again, ASK_AGAIN_MS))
  }
}

let started = false
let lastAsked = 0
let checking: Promise<boolean> | null = null
let plainFetch: typeof fetch | null = null

/**
 * A file of this build did not load. That is an update only when the server says it runs another build: offline, an
 * unanswered question or the same build leave the page as it is. Resolves to whether this page is now stale.
 */
export function checkNewBuild(): Promise<boolean> {
  return (checking ??= (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
    try {
      const r = await (plainFetch ?? fetch)('/api/version', { cache: 'no-store' })
      if (!r.ok) return false
      const v = await r.json() as { build?: string; protocol: number; minClientProtocol: number; maxClientProtocol: number }
      if (!v.build || v.build === BUILD) return false
      sawServer({ build: v.build, protocol: v.protocol, min: v.minClientProtocol, max: v.maxClientProtocol })
      setUpdateState('stale')
      return true
    } catch { return false }
  })().finally(() => { checking = null }))
}
/** Installs the handshake on this page: headers on every request to /api, answers read, files of an old build watched. */
export function watchVersion() {
  if (started || typeof window === 'undefined') return
  started = true
  const plain = window.fetch.bind(window)
  plainFetch = plain
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const ours = url.startsWith('/api/') || url.startsWith(`${location.origin}/api/`)
    if (!ours) return plain(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    headers.set(CLIENT_HEADER, clientHeader())
    let res: Response
    try { res = await plain(input, { ...init, headers }) } catch (e) {
      // A request the page itself cancelled says nothing about the server.
      if ((e as Error)?.name !== 'AbortError') reportServer({ failed: true })
      throw e
    }
    reportServer({ status: res.status })
    sawServer(parseServer(res.headers.get(SERVER_HEADER)))
    if (res.status === 426) res.clone().json().then(sawRefusal).catch(() => {})
    return res
  }
  // A deploy is seen when the person comes back to the tab, without any write: one small question, at most once a minute.
  const ask = () => {
    if (document.hidden || Date.now() - lastAsked < 60_000) return
    lastAsked = Date.now()
    plain('/api/version', { cache: 'no-store' }).then((r) => { reportServer({ status: r.status }); return r.ok ? r.json() : null }).then((v) => v && sawServer({ build: v.build, protocol: v.protocol, min: v.minClientProtocol, max: v.maxClientProtocol })).catch(() => reportServer({ failed: true }))
  }
  window.addEventListener('focus', ask)
  document.addEventListener('visibilitychange', ask)
  // A lazy file of this build did not load: ask whether the server was updated before saying so.
  window.addEventListener('unhandledrejection', (e) => { if (isStaleChunk(e.reason)) void checkNewBuild() })
  window.addEventListener('error', (e) => {
    const el = e.target as HTMLElement | null
    if (isStaleChunk(e.error ?? e.message) || (el && el !== (window as unknown as HTMLElement) && /\/_next\/static\//.test((el as HTMLScriptElement).src ?? (el as HTMLLinkElement).href ?? ''))) void checkNewBuild()
  }, true)
}

/**
 * Reloads once what waits is sent and the open pages are written, for at most a few seconds. Whatever could not go is kept in
 * IndexedDB and is sent by the new page. Without an answering server nothing is reloaded, and this resolves to false.
 */
export async function reloadSafely(flush: () => Promise<unknown>, ms = 5000): Promise<boolean> {
  if ((typeof navigator !== 'undefined' && navigator.onLine === false) || !(await serverUp())) return false
  await Promise.race([flush().catch(() => {}), new Promise((r) => setTimeout(r, ms))])
  location.reload()
  return true
}
