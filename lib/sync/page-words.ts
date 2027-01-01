/**
 * The two things a page edited together sends (lib/sync/doc-provider.ts): the words typed here, in order, one request at a time,
 * each kept until the server has answered for it; and where the cursor stands, which is only worth sending while it is true.
 */
import * as Y from 'yjs'
import { encodeAwarenessUpdate, type Awareness } from 'y-protocols/awareness'
import { classify, retryDelay, type SaveFailure } from './retry'
import { writesAllowed } from './version'

const SEND_MS = 120
const AWARENESS_MS = 250

export function typedWords(o: {
  post: (update: Uint8Array) => Promise<unknown>
  /** Whether the line to the server is up. */
  live: () => boolean
  /** What waits, or why, has changed. */
  changed: () => void
  /** The server has answered for everything. */
  answered: () => void
  /** The server's page is another one now (409), or it has none (404): what waits is kept. */
  turned: (status: 404 | 409) => void
}) {
  let waiting: Uint8Array[] = []
  let sending = false
  let attempt = 0
  let soon: ReturnType<typeof setTimeout> | undefined
  let delayed: ReturnType<typeof setTimeout> | undefined
  let refusal: string | undefined

  async function send(): Promise<void> {
    if (sending || delayed !== undefined || !o.live() || !waiting.length) return
    // This page and the server may not write to each other now (an update or a rollback): what is typed waits, here and in IndexedDB.
    if (!writesAllowed()) { o.changed(); return }
    sending = true
    const batch = waiting
    waiting = []
    o.changed()
    try {
      await o.post(Y.mergeUpdates(batch))
      attempt = 0
      refusal = undefined
      sending = false
      if (!waiting.length) o.answered()
    } catch (e) {
      // Kept, in order, before anything typed since.
      waiting = [...batch, ...waiting]
      sending = false
      const why = classify(e), status = (e as SaveFailure).status
      if (status === 409 || status === 404) { o.turned(status); return }
      // Refused for the version: kept; sent when the versions agree, or by the reloaded page.
      if (why === 'upgrade') return
      if (why !== 'transient') { refusal = (e as Error).message; return }
      attempt++
      // More typing and reconnects must not bypass the server's Retry-After.
      delayed = setTimeout(() => {
        delayed = undefined
        void send()
      }, retryDelay(attempt, { retryAfter: (e as SaveFailure).retryAfter }))
      return
    } finally {
      o.changed()
    }
    if (waiting.length) void send()
  }

  return {
    pending: () => waiting.length > 0 || sending,
    /** Why the server would not take them, when it said so. */
    refusal: () => refusal,
    add(update: Uint8Array) {
      waiting.push(update)
      o.changed()
      clearTimeout(soon)
      soon = setTimeout(() => void send(), SEND_MS)
    },
    /** What the server said it lacks, on a line that has just come up: it goes with the rest. */
    owe(update: Uint8Array) { waiting.push(update) },
    send,
    /** The line is up again: earlier failures say nothing of it. */
    fresh() { attempt = 0; refusal = undefined },
    /** Stops; answers with what was still waiting. */
    stop() {
      clearTimeout(soon); clearTimeout(delayed)
      return waiting.length ? Y.mergeUpdates(waiting) : null
    },
  }
}

export function cursors(awareness: Awareness, post: (update: Uint8Array) => Promise<unknown>, live: () => boolean) {
  let changed = new Set<number>()
  let timer: ReturnType<typeof setTimeout> | undefined
  awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
    if (origin !== 'local') return
    for (const id of [...added, ...updated, ...removed]) changed.add(id)
    timer ??= setTimeout(() => { timer = undefined; void send() }, AWARENESS_MS)
  })
  async function send(...also: number[]) {
    const ids = [...changed, ...also]
    changed = new Set()
    // Cursors are not data: the next move sends them again.
    if (ids.length && live()) await post(encodeAwarenessUpdate(awareness, ids)).catch(() => {})
  }
  return { send, stop: () => clearTimeout(timer) }
}
