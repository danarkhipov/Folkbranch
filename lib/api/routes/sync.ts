import { errorFor } from '@/lib/i18n-errors'
// The sync engine's routes: the outbox of a page (lib/sync/engine.ts) and pages edited together (lib/sync/doc-provider.ts).
// Only for people signed in on the app's own pages: tokens and links are refused (lib/access/policy.ts). Every change goes through the
// same operations as the REST routes (lib/sync-server/push.ts, lib/sync-server/doc-store.ts).
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { OpError, type Actor } from '@/lib/ops/core'
import { assertPageVisible } from '@/lib/ops/pages'
import { push } from '@/lib/sync-server/push'
import { archiveEpoch, Restored } from '@/lib/sync-server/epoch'
import { applyAwareness, applyEdit, collabOn, EpochChanged, fromB64, join, persist } from '@/lib/sync-server/doc-store'
import { STREAM_HEADERS } from '@/lib/live'
import { CLIENT_HEADER, parseClient } from '@/lib/sync/protocol'
import { type Route, route } from '../router'

/** A page reconnects by itself; a session that ended cannot keep listening for long. */
const MAX_LIFE_MS = 10 * 60 * 1000
const PING_MS = 25_000
const MAX_BACKLOG = 200

/**
 * Which page is edited together: one the editor can see. A reader never gets here (`page.edit`) and reads the page's JSON as before, with the
 * names they may not see taken out (getPage); the shared state holds the text as written, so it is never sent to them.
 */
function mayEdit(actor: Actor, pageId: string) {
  if (!collabOn()) throw new OpError(404, 'shared editing is off')
  assertPageVisible(actor, pageId)
}

const edit = z.object({
  client: z.string().max(40),
  epoch: z.string().max(40),
  update: z.string().max(80 * 1024 * 1024).optional(),
  awareness: z.string().max(1024 * 1024).optional(),
  /** Write the page now (before an undo, an export, leaving): answered once it is written. */
  flush: z.boolean().optional(),
})

export const syncRoutes: Route[] = [
  route('GET', 'sync/config', 'app.use', 'What the sync engine offers on this server, and the archive epoch (it changes when a copy is restored or the tree replaced)', () => ({ collab: collabOn(), epoch: archiveEpoch() })),
  route('POST', 'sync/push', 'app.use', 'Apply a batch of changes from a page, each once; 410 restored when the epoch it names is not the archive\'s', async ({ actor, body, req, lang }) => {
    try {
      // A page shows a refusal to a person, in their language; a program with a key keeps the English it matches on.
      return await push(actor, await body(), parseClient(req.headers.get(CLIENT_HEADER)).protocol, lang ? (e) => errorFor(e, lang) : undefined)
    } catch (e) {
      // Not a refusal of one change: the whole batch was made against an archive that is gone. The page keeps it aside and reloads.
      if (e instanceof Restored) return Response.json({ error: e.message, code: e.code, epoch: e.epoch }, { status: 410 })
      throw e
    }
  }),

  route('GET', 'sync/doc/:id', 'page.edit', 'Listen to a page edited together', ({ actor, params, query, req }) => {
    mayEdit(actor, params.id)
    const encoder = new TextEncoder()
    const id = query.get('client')?.slice(0, 40) || nanoid(10)
    const sv = query.get('sv')
    let disconnect: () => void
    let closed = false
    const stream = new ReadableStream({
      start(out) {
        const timers: { life?: NodeJS.Timeout; ping?: NodeJS.Timeout } = {}
        const close = () => {
          if (closed) return
          closed = true
          clearTimeout(timers.life); clearInterval(timers.ping)
          try { out.close() } catch {}
        }
        const send = (event: string, data: unknown) => {
          if (closed) return
          if ((out.desiredSize ?? 0) < -MAX_BACKLOG) throw new Error('page stopped reading')
          out.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        }
        try {
          disconnect = join(params.id, { id, userId: actor.userId, send, close }, sv ? fromB64(sv) : undefined)
        } catch (e) {
          send('error', { error: (e as Error).message })
          close()
          return
        }
        timers.ping = setInterval(() => { try { send('ping', {}) } catch { disconnect() } }, PING_MS).unref()
        timers.life = setTimeout(disconnect, MAX_LIFE_MS).unref()
        if (req.signal.aborted) disconnect()
        else req.signal.addEventListener('abort', disconnect, { once: true })
      },
      cancel() { disconnect?.() },
    })
    return new Response(stream, { headers: STREAM_HEADERS })
  }),

  route('POST', 'sync/doc/:id', 'page.edit', 'Send edits, cursors, or ask a page edited together to be written now', async ({ actor, params, body }) => {
    mayEdit(actor, params.id)
    const b = edit.parse(await body())
    let answer: Record<string, unknown> = { ok: true }
    try {
      if (b.update) answer = { ...answer, ...applyEdit(actor, params.id, b.epoch, fromB64(b.update), b.client) }
    } catch (e) {
      // The page's shared state was made anew (a restore, a replacing import, a rebuilt cache): the page keeps its text aside and starts over.
      if (e instanceof EpochChanged) return Response.json({ error: e.message, code: 'restored' }, { status: 409 })
      throw e
    }
    if (b.awareness) applyAwareness(actor, params.id, fromB64(b.awareness), b.client)
    if (b.flush) {
      const r = persist(params.id)
      if (r.error) throw new OpError(422, r.error)
    }
    return answer
  }),
]
