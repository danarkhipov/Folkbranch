import { genogramRoutes } from './shared-genogram'
import { createHash } from 'node:crypto'
import { lookRoutes } from './shared-look'
import { z } from 'zod'
import { DATE_FORMATS } from '@/lib/dates-format'
import { setFocus } from '@/lib/live'
import { OpError } from '@/lib/ops/core'
import { avatarSize } from '@/lib/avatar-sizes'
import * as media from '@/lib/ops/media'
import { mergePeople, previewMerge } from '@/lib/ops/merge-people'
import { duplicateRoutes } from './shared-discovery'
import * as pages from '@/lib/ops/pages'
import * as people from '@/lib/ops/people'
import * as settings from '@/lib/ops/settings'
import { viewRoutes } from './shared-views'
import * as places from '@/lib/ops/places'
import { applyPointGuess, loadGazetteer, placePointGuesses } from '@/lib/ops/place-guesses'
import { getContacts, saveContacts } from '@/lib/ops/contacts'
import { type Route, op, route } from '../router'

export const familyRoutes: Route[] = [
  route('GET', 'places', 'tree.read', 'Places with what they belong to and their other names', ({ actor }) => places.listPlaces(actor)),
  route('POST', 'places', 'place.edit', 'Add a place', async ({ actor, body }) => places.savePlace(actor, null, await body())),
  route('PUT', 'places/:id', 'place.edit', 'Change a place', async ({ actor, params, body }) => places.savePlace(actor, params.id, await body())),
  route('DELETE', 'places/:id', 'place.delete', 'Delete a place; what was inside it moves up', ({ actor, params }) => places.deletePlace(actor, params.id)),
  route('POST', 'places/:id/merge', 'place.delete', 'Merge another record of the same place into this one', async ({ actor, params, body }) => places.mergePlaces(actor, params.id, String(((await body()) as { from?: unknown })?.from ?? ''))),
  route('GET', 'place-guesses', 'editors.read', 'Places without a map point, each with up to three candidates from the GeoNames extract shipped with the app (matched on this server; editors only)', async ({ actor }) => { await loadGazetteer(); return placePointGuesses(actor) }),
  route('POST', 'place-guesses', 'place.edit', 'Set a place\'s point from a GeoNames candidate: { placeId or text, geonameId }', async ({ actor, body }) => { await loadGazetteer(); return applyPointGuess(actor, await body()) }),
  ...genogramRoutes,
  ...lookRoutes,
  op('PUT', 'tie-kinds/:id', 'set_tie_kind_hidden', ({ params }, b) => ({ ...b, id: params.id })),
  route('GET', 'repositories', 'tree.read', 'Archives and other places sources are kept', ({ actor }) => places.listRepositories(actor)),
  route('POST', 'repositories', 'place.edit', 'Add an archive', async ({ actor, body }) => places.saveRepository(actor, null, await body())),
  route('PUT', 'repositories/:id', 'place.edit', 'Change an archive', async ({ actor, params, body }) => places.saveRepository(actor, params.id, await body())),
  route('DELETE', 'repositories/:id', 'place.delete', 'Delete an archive', ({ actor, params }) => places.deleteRepository(actor, params.id)),
  route('GET', 'persons/:id/contacts', 'contact.edit', 'How to reach a living relative: editors only', ({ actor, params }) => getContacts(actor, params.id)),
  route('PUT', 'persons/:id/contacts', 'contact.edit', 'Change how to reach a living relative', async ({ actor, params, body }) => saveContacts(actor, params.id, await body())),
  ...viewRoutes,
  route('GET', 'me', 'tree.read', 'Who is calling', ({ actor }) => ({ id: actor.userId, name: actor.name, role: actor.role, personId: actor.personId })),
  route('PATCH', 'me', 'app.use', 'Link my account to a card', async ({ actor, body }) => settings.setMyPerson(actor, z.object({ personId: z.string().nullable() }).parse(await body()).personId)),
  route('PUT', 'me/date-format', 'app.use', 'Choose how I read dates (null follows the archive)', async ({ actor, body }) => { settings.setPersonalDateFormat(actor.userId, z.object({ format: z.enum(DATE_FORMATS).nullable() }).parse(await body()).format) }),
  route('PUT', 'me/assistant-shown', 'app.use', 'Show or hide the AI assistant on my screen (a preference of the interface; agents are not affected)', async ({ actor, body }) => { settings.setAssistantShownFor(actor.userId, z.object({ on: z.boolean() }).parse(await body()).on) }),
  route('GET', 'graph', 'tree.read', 'Everyone and all links', ({ actor, req }) => {
    const page = people.graphForPage(actor)
    const tag: Record<string, string> = page.etag ? { ETag: page.etag, 'Cache-Control': 'private, no-cache' } : {}
    if (page.etag && req.headers.get('if-none-match') === page.etag) return new Response(null, { status: 304, headers: tag })
    return new Response(page.body(), { headers: { 'Content-Type': 'application/json', ...tag } })
  }),
  route('POST', 'presence', 'app.use', 'Which card this page has open', async ({ actor, body }) => {
    const b = z.object({ client: z.string(), focusId: z.string().nullable() }).parse(await body())
    setFocus(actor.userId, b.client, b.focusId)
    return { ok: true }
  }),

  ...duplicateRoutes,
  route('GET', 'merge/preview', 'editors.read', 'What merging two cards would do', ({ actor, query }) => previewMerge(actor, query.get('keep') ?? '', query.get('drop') ?? '')),
  route('POST', 'merge', 'person.merge', 'Merge two cards into one', async ({ actor, body }) => mergePeople(actor, await body())),

  op('POST', 'persons', 'create_person'),
  op('PATCH', 'persons/:id', 'update_person', ({ params }, { seen, ...patch }) => ({ id: params.id, patch, seen })),
  op('DELETE', 'persons/:id', 'delete_person', ({ params }) => ({ id: params.id })),
  route('GET', 'persons/:id/avatar', 'tree.read', 'Avatar image; s=32, 64, 128, 256 or 512 for its size in px, tone=past for the quieter colours of those who have died', async ({ actor, params, query, req }) => {
    const p = people.getPersonRow(params.id)
    // The same check for every size: a copy already cut is never given to someone who may not see the photo.
    if (people.hiddenFor(actor, p) || !p.avatarMediaId || !media.canSeeMedia(actor, p.avatarMediaId)) throw new OpError(404, 'no avatar')
    // Asked about each time, like photos: see media/:id/file.
    const size = avatarSize(query.get('s'))
    const past = query.get('tone') === 'past'
    const accept = req.headers.get('accept') ?? ''
    // Only a browser that names the pictures it reads, and WebP not among them, is given JPEG.
    const format = /image\/(?!webp)/.test(accept) && !accept.includes('image/webp') ? 'jpeg' : 'webp'
    const etag = `"${p.avatarMediaId}-${p.updatedAt}${size ? `-${size}` : ''}${past ? '-past' : ''}${format === 'jpeg' ? '-j' : ''}"`
    const headers = { 'Cache-Control': 'private, no-cache', Vary: 'Accept', ETag: etag }
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })
    return new Response(new Uint8Array(await media.readAvatar(p.avatarMediaId, p.avatarCrop, size, format, past)), { headers: { ...headers, 'Content-Type': `image/${format}` } })
  }),
  // Many portraits in one answer, for the chart: a request each, on a slow line, waited a round trip per six. The same check and
  // the same copies as one by one; tone=past for those who have died, by the archive. The answer: a 4-byte length, the index in
  // JSON ([[id, bytes], …], in the order asked, only those this person may see), then the pictures one after another.
  route('GET', 'avatars', 'tree.read', 'Avatar images of many people at once; s=32, 64, 128, 256 or 512, ids=comma-separated (at most 400)', async ({ actor, query, req }) => {
    const size = avatarSize(query.get('s'))
    if (!size) throw new OpError(400, 's is one of 32, 64, 128, 256, 512')
    const ids = [...new Set((query.get('ids') ?? '').split(',').filter(Boolean))]
    if (!ids.length || ids.length > 400) throw new OpError(400, 'ids: 1 to 400')
    const accept = req.headers.get('accept') ?? ''
    const format = /image\/(?!webp)/.test(accept) && !accept.includes('image/webp') ? 'jpeg' : 'webp'
    const rows = ids.flatMap((id) => {
      let p: ReturnType<typeof people.getPersonRow> | undefined
      try { p = people.getPersonRow(id) } catch { p = undefined }
      return p && !people.hiddenFor(actor, p) && p.avatarMediaId && media.canSeeMedia(actor, p.avatarMediaId) ? [p] : []
    })
    const etag = `"pack-${createHash('sha1').update(rows.map((p) => `${p.id}:${p.avatarMediaId}:${p.updatedAt}:${p.living ? 1 : 0}`).join(',')).digest('hex').slice(0, 20)}-${size}${format === 'jpeg' ? '-j' : ''}"`
    const headers = { 'Cache-Control': 'private, no-cache', Vary: 'Accept', ETag: etag }
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers })
    // One picture that cannot be read leaves only itself out (the page asks for it alone, and is told why), not the whole answer.
    const read = await Promise.all(rows.map((p) => media.readAvatar(p.avatarMediaId!, p.avatarCrop, size, format, !p.living).catch(() => null)))
    const kept = rows.flatMap((p, i) => (read[i] ? [[p, read[i]!] as const] : []))
    const parts = kept.map(([, b]) => b)
    const index = new TextEncoder().encode(JSON.stringify(kept.map(([p], i) => [p.id, parts[i].length])))
    const head = new Uint8Array(4)
    new DataView(head.buffer).setUint32(0, index.length)
    return new Response(new Blob([head, index, ...parts.map((b) => new Uint8Array(b))]), { headers: { ...headers, 'Content-Type': 'application/octet-stream', 'X-Avatar-Format': format } })
  }),
  op('PUT', 'persons/:id/avatar', 'set_avatar', ({ params }, b) => ({ ...b, personId: params.id })),
  route('GET', 'persons/:id/pages', 'tree.read', 'Pages about a person', ({ actor, params }) => pages.listPages(actor, params.id)),
  route('GET', 'persons/:id/media', 'tree.read', 'Photos of a person', ({ actor, params }) => media.listPersonMedia(actor, params.id)),

  op('POST', 'relations', 'add_relation'),
  op('POST', 'relations/remove', 'remove_parent_links'),
  op('PATCH', 'relations/:type/:id', 'update_relation', ({ params }, b) => ({ ...b, type: params.type, id: params.id })),
  op('POST', 'relations/set-parents', 'set_parents'),
  op('POST', 'relations/:type/:id/move', 'move_relation', ({ params }, b) => ({ ...b, type: params.type, id: params.id })),
  op('DELETE', 'relations/:type/:id', 'remove_relation', ({ params }) => ({ type: params.type, id: params.id })),

  op('POST', 'ties', 'add_tie'),
  op('PATCH', 'ties/:id', 'update_tie', ({ params }, b) => ({ ...b, id: params.id })),
  op('DELETE', 'ties/:id', 'remove_tie', ({ params }) => ({ id: params.id })),
]
