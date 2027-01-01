/**
 * "The server is updating or restarting" (docs/UPDATE-SAFETY.md): while a new version migrates the archive the server does not
 * listen at all, and an open page only sees failed requests. This tells that apart from being offline and from a healthy server,
 * so the sync indicator can say what is going on instead of looking broken. It decides nothing about saving: the outbox and the
 * editors keep their own retries and keep every change.
 *
 * The rule (`restartingState`): the browser says it is online, and every request to the server has failed (the connection
 * failed, or 502/503/504) for at least `RESTART_AFTER_MS`, with no answer that worked in between. One request that works ends it
 * at once. A page that is idle asks `GET /api/version` itself every `PROBE_MS` while this runs, so it never stays stuck.
 */
export const RESTART_AFTER_MS = 4000
export const PROBE_MS = 3000

export type ServerLink = 'healthy' | 'restarting' | 'offline'

/** The pure decision. `failingSince` is when the first failure of the current run was seen (null: the last answer worked). */
export function restartingState(i: { online: boolean; failingSince: number | null; now: number; after?: number }): ServerLink {
  if (!i.online) return 'offline'
  if (i.failingSince === null) return 'healthy'
  return i.now - i.failingSince >= (i.after ?? RESTART_AFTER_MS) ? 'restarting' : 'healthy'
}

/** Whether an answer or a failure means "the server is not up" (a 5xx from the app itself, such as 500, is not). */
export function serverDown(r: { status?: number; failed?: boolean }): boolean {
  return !!r.failed || r.status === 502 || r.status === 503 || r.status === 504
}

let failingSince: number | null = null
let shown = false
let timer: ReturnType<typeof setTimeout> | undefined
let probing: ReturnType<typeof setInterval> | undefined
const listeners = new Set<() => void>()
const onlineNow = () => typeof navigator === 'undefined' || navigator.onLine !== false

export const isRestarting = () => shown
export const subscribeRestarting = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

function evaluate() {
  clearTimeout(timer)
  const next = restartingState({ online: onlineNow(), failingSince, now: Date.now() }) === 'restarting'
  if (next !== shown) { shown = next; listeners.forEach((l) => l()) }
  // The moment it should start showing, even when nothing else happens meanwhile.
  if (!shown && failingSince !== null && onlineNow()) timer = setTimeout(evaluate, Math.max(50, failingSince + RESTART_AFTER_MS - Date.now() + 20))
  if (failingSince === null) stopProbing()
}

let asking = false
function stopProbing() { clearInterval(probing); probing = undefined }
function startProbing() {
  if (probing || typeof window === 'undefined') return
  probing = setInterval(() => {
    // One at a time: a server that answers slowly would have the browser's few connections filled with the question.
    if (asking || !onlineNow()) return
    asking = true
    // The plain fetch of the page (not the one that reports here): asked about the version, which writes nothing.
    fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(10_000) }).then((r) => reportServer({ status: r.status }), () => reportServer({ failed: true })).finally(() => { asking = false })
  }, PROBE_MS)
}

/** An answer from the server (or a failure to get one). Called for every request of the page to /api and by the probe. */
export function reportServer(r: { status?: number; failed?: boolean }) {
  if (serverDown(r)) {
    if (failingSince === null) failingSince = Date.now()
    startProbing()
  } else failingSince = null
  evaluate()
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', evaluate)
  window.addEventListener('offline', evaluate)
}

/** For tests. */
export function resetRestarting() { failingSince = null; shown = false; asking = false; clearTimeout(timer); stopProbing() }
