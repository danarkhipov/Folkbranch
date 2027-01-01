// The chronicle: what was going on around the family. Agents write with an editor token or a session;
// everyone reads it through the one filter in lib/ops/chronicle.ts.
import * as chronicle from '@/lib/ops/chronicle'
import { LANGS } from '@/lib/chronicle'
import { createHash } from 'node:crypto'
import { dataStamp, getDb } from '@/lib/db'
import type { Actor } from '@/lib/ops/core'
import { OpError, withHistoryScope } from '@/lib/ops/core'
import { z } from 'zod'
import { type Route, op, route } from '../router'

// Tags are small and tied to a database connection and the complete visibility context, never to a shared URL alone.
const tagCaches = new WeakMap<object, { stamp: string; tags: Map<string, string> }>()
const actorKey = (actor: Actor) => JSON.stringify([actor.userId, actor.name, actor.role, actor.personId, actor.tokenId, actor.assistant,
  actor.guest && [actor.guest.viewId, actor.guest.only ? [...actor.guest.only].sort() : null]])
const matches = (req: Request, tag: string) => {
  const tags = req.headers.get('if-none-match')?.split(',').map((value) => value.trim().replace(/^W\//, '')) ?? []
  return tags.includes(tag.slice(2)) || tags.includes('*')
}

const version = (req: Request) => {
  const header = req.headers.get('if-match')
  if (header === null) return undefined
  if (!/^(?:\d+|"\d+")$/.test(header)) throw new OpError(400, 'If-Match must be the entry updatedAt')
  const value = Number(header.replaceAll('"', ''))
  if (!Number.isSafeInteger(value)) throw new OpError(400, 'If-Match must be the entry updatedAt')
  return value
}

export const chronicleRoutes: Route[] = [
  { ...route('GET', 'chronicle', 'tree.read', 'What was going on around the family, without the shapes', ({ actor, req, query }) => {
    // The map needs only the text it can display. Full reads remain available to other clients.
    const display = query.get('display') === '1'
    const language = (name: string) => { const value = query.get(name); return LANGS.find((l) => l === value) ?? '' }
    const lang = display ? language('lang') : '', archiveLang = display ? language('archiveLang') : ''
    const stamp = dataStamp(), db = getDb().$client, key = JSON.stringify([actorKey(actor), display, lang, archiveLang])
    let cache = tagCaches.get(db)
    if (stamp && (!cache || cache.stamp !== stamp)) { cache = { stamp, tags: new Map() }; tagCaches.set(db, cache) }
    const saved = stamp ? cache?.tags.get(key) : undefined
    if (saved && matches(req, saved)) return new Response(null, { status: 304, headers: { ETag: saved, 'Cache-Control': 'private, no-cache', Vary: 'Cookie, Authorization' } })
    // Hash the filtered response itself: a tag from a different role cannot validate a more private representation.
    const body = JSON.stringify(chronicle.listChronicle(actor, display ? { lang, archiveLang } : undefined))
    // A weak validator stays valid if a proxy compresses the response on its way to the reader.
    const tag = `W/"${createHash('sha256').update(body).digest('base64url')}"`
    const headers = { ETag: tag, 'Cache-Control': 'private, no-cache', Vary: 'Cookie, Authorization' }
    if (stamp && cache) {
      if (cache.tags.size >= 128 && !cache.tags.has(key)) cache.tags.delete(cache.tags.keys().next().value!)
      cache.tags.set(key, tag)
    }
    if (matches(req, tag)) return new Response(null, { status: 304, headers })
    return new Response(body, { headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } })
  }), conditional: true },
  // Before the list: a page asks for the entries only when one of the owner's switches shows them.
  route('GET', 'chronicle/switches', 'tree.read', 'Whether the map shows the history (shapes) and the chronicle (words), for this caller', ({ actor }) => chronicle.getSwitches(actor)),
  route('GET', 'chronicle/:key/shape', 'tree.read', "One entry's shape on the map: zones, a route or places", ({ actor, params }) => chronicle.shapeFor(actor, params.key)),
  route('GET', 'chronicle/:key/edit', 'chronicle.form', 'Entry for the owner to edit', ({ actor, params }) => chronicle.entryForEditing(actor, params.key)),
  route('PUT', 'chronicle/:key/edit', 'chronicle.form', 'Create an entry as the owner', async ({ actor, params, body }) => {
    const input = await body()
    const { result, historyId } = await withHistoryScope(() => chronicle.putEntry(actor, params.key, input, null))
    return { ...result, historyId }
  }),
  route('PATCH', 'chronicle/:key/edit', 'chronicle.form', 'Edit an entry as the owner', async ({ actor, params, body }) => {
    const input = await body()
    const { result, historyId } = await withHistoryScope(() => chronicle.editEntry(actor, params.key, input))
    return { ...result, historyId }
  }),
  route('DELETE', 'chronicle/:key/edit', 'chronicle.form', 'Delete an entry as the owner', async ({ actor, params, body }) => {
    chronicle.entryForEditing(actor, params.key)
    const { seen } = z.object({ seen: z.number() }).strict().parse(await body())
    const { historyId } = await withHistoryScope(() => chronicle.deleteEntry(actor, params.key, seen))
    return { historyId }
  }),
  // Registry writes respect token review and record history.
  { ...op('PUT', 'chronicle/:key', 'chronicle_put', (c, entry) => ({ key: c.params.key, entry, seen: version(c.req) })), bodySchema: chronicle.entryInput, versionHeader: true },
  { ...op('DELETE', 'chronicle/:key', 'chronicle_delete', (c) => ({ key: c.params.key, seen: version(c.req) })), versionHeader: true },
  route('PUT', 'chronicle', 'visibility.edit', 'The owner\'s switches: history on the map, the chronicle, and who sees them', async ({ actor, body }) => chronicle.setSwitches(actor, await body())),
]
