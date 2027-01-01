import { z } from 'zod'
import { type Actor, OpError } from '../core'
import { listPlaces } from '../places'
import { foldText } from '../../util/fold'
import { duplicateCandidates, previewMerge } from '../merge-people'
import { loadGazetteer, placePointGuesses } from '../place-guesses'
import { createRequest, listRequests } from '../story-requests'
import { similarPlaces } from '../../places'
import { visiblePerson, personNameOf } from './people-shown'
import { type ToolDef } from './types'
import { id, text } from './shapes'

const personRef = (a: Actor, id: string) => ({ id, name: personNameOf(a, id) })
const nothingLeft = () => ({ created: true as const, note: 'The link is shown to the person in the chat. You do not have it.' })

/**
 * What the app does for a person on its own pages and an agent can now do too: story links, what a merge would do, places
 * that look alike, and point candidates. Merging two cards stays a person's own action on the page (see mergePeople).
 */
export const PAGE_WORK: Omit<ToolDef, 'output'>[] = [
  { name: 'list_story_requests', access: 'editors.read', description: 'Open links that ask a relative to tell a story: who each is about and for, the question, when it expires, how many recordings came and how many wait for review. Never the link itself: it cannot be shown again.', input: z.object({}),
    run: (a) => listRequests(a).map((r) => ({ id: r.id, personId: r.personId, about: r.about, tellerName: r.tellerName, question: r.question, received: r.received, expiresAt: r.expiresAt, createdAt: r.createdAt, waiting: r.waiting.length, state: r.waiting.length ? 'recordings wait for review' : r.received ? 'recordings reviewed' : 'waiting for a recording' })) },
  { name: 'create_story_request', access: 'story.ask', description: 'Make a link asking a relative to tell a story about a person, one question a line. Whoever holds the link can only send a recording, which waits for review. The person sees the link in the chat; you never get it.',
    input: z.object({ personId: z.string(), tellerName: z.string().max(120).default(''), question: z.string().max(1200).default(''), days: z.number().int().min(1).max(365).default(60) }),
    describe: (a, x) => [personNameOf(a, x.personId), x.tellerName].filter(Boolean).join(', '),
    run: (a, x) => {
      visiblePerson(a, x.personId)
      const { token } = createRequest(a, { personId: x.personId, tellerName: x.tellerName, question: x.question, expiresInDays: x.days })
      return { created: true, link: `/tell/${token}` }
    },
    forModel: nothingLeft },
  { name: 'find_duplicates', access: 'editors.read', description: 'Pairs of cards that may be one person, best first, with why. Compare a pair with preview_merge. Merging is done by a person on the card.', input: z.object({}),
    run: async (a) => (await duplicateCandidates(a)).map((d) => ({ a: personRef(a, d.a), b: personRef(a, d.b), score: d.score, why: d.why })) },
  { name: 'preview_merge', access: 'editors.read', description: 'What merging two cards would do: whether it is allowed (and if not, why), warnings, each field of both, and what each card holds. Changes nothing. Tell the person; the merge itself is theirs to do on the card.', input: z.object({ keepId: z.string(), dropId: z.string() }),
    run: (a, x) => previewMerge(a, x.keepId, x.dropId) },
  { name: 'list_similar_places', access: 'editors.read', description: 'Pairs of place records that look like one place (a shared name and the same parent, or within 2 km). Merge a pair with merge_places.', input: z.object({}),
    run: (a) => similarPlaces(listPlaces(a)).map(([p, q]) => ({ a: { id: p.id, name: p.name, kind: p.kind, parentId: p.parentId }, b: { id: q.id, name: q.name, kind: q.kind, parentId: q.parentId } })) },
  { name: 'get_place_suggestions', access: 'editors.read', description: 'Up to three candidates for the map point of a place that has none, from the GeoNames extract in the app, with why each ranks where it does. Setting the point is update_place with the lat and lon you choose.',
    input: z.object({ placeId: z.string().optional(), name: z.string().optional() }),
    run: async (a, x) => {
      if (!x.placeId && !x.name?.trim()) throw new OpError(400, 'pass placeId or name')
      // Unpacked off the main thread, as the Places tab does: whoever asks first holds up nobody else.
      await loadGazetteer()
      const { guesses, snapshot } = placePointGuesses(a)
      const found = guesses.find((g) => (x.placeId ? g.placeId === x.placeId : foldText(g.text) === foldText(x.name)))
      return { snapshot, candidates: (found?.candidates ?? []).slice(0, 3).map((c) => ({ geonameId: c.id, name: c.ru || c.name, country: c.cc, region: c.regionRu || c.region, lat: c.lat, lon: c.lon, matched: c.matched, why: c.why })), note: found ? undefined : snapshot ? 'This place has a point already, holds other places, or is unknown here.' : 'The GeoNames extract is not installed on this server.' }
    } },
]

export const answers: Record<string, z.ZodType> = {
  list_story_requests: z.array(z.object({ id, personId: id, about: text, tellerName: text, question: text, received: z.number(), expiresAt: z.number().nullable(), createdAt: z.number(), waiting: z.number(), state: text })),
  create_story_request: z.object({ created: z.literal(true), link: text }),
  find_duplicates: z.array(z.object({ a: z.object({ id, name: text }), b: z.object({ id, name: text }), score: z.number(), why: z.array(text) })),
  preview_merge: (() => {
    const side = z.object({ id, name: text, updatedAt: z.number(), parents: z.number(), children: z.number(), unions: z.number(), pages: z.number(), photos: z.number(), stories: z.number(), contacts: z.number() })
    return z.object({ blocked: text.nullable(), warnings: z.array(text), fields: z.array(z.object({ field: text, keep: text, drop: text })), keep: side, drop: side })
  })(),
  list_similar_places: z.array(z.object({ a: z.object({ id, name: text, kind: text, parentId: id.nullable() }), b: z.object({ id, name: text, kind: text, parentId: id.nullable() }) })),
  get_place_suggestions: z.object({ snapshot: text.nullable(), candidates: z.array(z.object({ geonameId: z.number(), name: text, country: text, region: text, lat: z.number(), lon: z.number(), matched: text, why: z.array(text) })), note: text.optional() }),
}
