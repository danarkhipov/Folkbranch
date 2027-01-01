// People and their links as they stand, parsed once per change, and as each viewer may see them (masked for a reader).
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { dataStamp, getDb, schema, statement } from '../db'
import type { Fact, Graph, Marker, Person, Source } from '../types'
import { personName, type Place } from '../types'
import { markerRules, shownToReaders, type MarkerRules } from '../genogram'
import { type Actor, isAgent, OpError, seesOnlyPublic } from './core'
import { say } from './app-config'
import { subgraph } from '../graph/select'
import { hiddenFor, isPrivate, maskPerson } from './privacy'
import { graphForModel } from './agent-view'
import { allTies, currentTieRules } from './ties'
import { tieShownToReaders, type TieRules } from '../genogram-ties'

export const label = (p: { givenName: string; surname: string } | undefined) => (p && personName(p)) || say('Untitled')

/**
 * The id a tool addresses each fact of a card by: its own, or, for one saved without (older cards, the demo family), a short
 * key made from its text, so a model can read it in get_person and send it back. Equal facts get -2, -3. Nothing is stored:
 * the key of such a fact changes when its text does, and the answer of the change gives the new one.
 */
export function factKeys(facts: readonly Fact[]): string[] {
  const seen = new Map<string, number>()
  return facts.map((f) => {
    if (f.id) return f.id
    const base = '~' + createHash('sha1').update([f.kind, f.date, f.place, f.note].join('\u0001')).digest('base64url').slice(0, 8)
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return n > 1 ? `${base}-${n}` : base
  })
}

export const PERSON_JSON = (r: any) => ({ ...r, tags: JSON.parse(r.tags ?? '[]') as string[], facts: JSON.parse(r.facts ?? '[]') as Fact[], sources: JSON.parse(r.sources ?? '[]') as Source[], claims: JSON.parse(r.claims ?? '[]'), markers: JSON.parse(r.markers ?? '[]') as Marker[] })

interface GraphEntry { stamp: string; graph: Graph; json?: string; hidden?: Map<string, Graph['persons'][number]>; markerRules?: MarkerRules; tieRules?: TieRules }

const shared = globalThis as unknown as { __folkbranch?: GraphEntry; __graphBoot?: string }

const BOOT = (shared.__graphBoot ??= Date.now().toString(36))

/** Everyone and all links as they stand, parsed once per change. Shared by all callers: read it, never change it. */
function wholeGraph() {
  const stamp = dataStamp()
  if (stamp && shared.__folkbranch?.stamp === stamp) return shared.__folkbranch
  const db = getDb()
  const graph = {
    persons: db.select().from(schema.persons).all().map(PERSON_JSON),
    parentChild: db.select().from(schema.parentChild).all(),
    unions: db.select().from(schema.unions).all(),
    ties: allTies(),
    withPages: db.selectDistinct({ id: schema.pages.personId }).from(schema.pages).all().map((r) => r.id),
  } as unknown as Graph
  const entry: GraphEntry = { stamp: stamp ?? '', graph }
  if (typeof process !== 'undefined' && process.env.VITEST) deepFreeze(graph)
  if (stamp) shared.__folkbranch = entry
  return entry
}

function deepFreeze(o: unknown) {
  if (!o || typeof o !== 'object' || Object.isFrozen(o)) return
  Object.freeze(o)
  Object.values(o).forEach(deepFreeze)
}

/** What decides which markers a reader may see, read once per change: the archive's own kinds come with the graph. */
const markerRulesOf = (entry: GraphEntry) => (entry.markerRules ??= markerRules(getDb().select({ id: schema.markerKinds.id, builtin: schema.markerKinds.builtin, sensitive: schema.markerKinds.sensitive, category: schema.markerKinds.category }).from(schema.markerKinds).all()))

/** What decides which ties a reader may see, read once per change, like the markers' rules. */
const tieRulesOf = (entry: GraphEntry) => (entry.tieRules ??= currentTieRules())

/** One masked copy of each living person per change, however many readers ask. */
const maskedOf = (entry: GraphEntry) => (entry.hidden ??= new Map(entry.graph.persons.filter(isPrivate).map((p) => [p.id, maskPerson(p)])))

function maskedGraph(actor: Actor): Graph {
  const entry = wholeGraph()
  const { graph } = entry
  if (!seesOnlyPublic(actor)) return graph
  const hidden = maskedOf(entry)
  const unseen = new Set(graph.persons.filter((p) => hiddenFor(actor, p)).map((p) => p.id))
  // Someone hidden may be named at another person's event, as a godparent or a witness: there they lose their name too.
  const named = (p: Person): Person => (p.facts.some((f) => f.people?.some((x) => x.personId && unseen.has(x.personId)))
    ? { ...p, facts: p.facts.map((f) => (f.people ? { ...f, people: f.people.map((x) => (x.personId && unseen.has(x.personId) ? { ...x, personId: null, name: '' } : x)) } : f)) }
    : p)
  // Health, addiction, violence and secrets stay with editors, on every card a reader sees, their own included.
  const rules = markerRulesOf(entry)
  const scrub = (p: Person): Person => {
    const q = named(p)
    const shown = (m: Marker) => shownToReaders(m, p, rules)
    return q.markers?.length && !q.markers.every(shown) ? { ...q, markers: q.markers.filter(shown) } : q
  }
  // A marriage says when and where the hidden person was: it stays as a line on the chart, without the dates or place.
  const unions = graph.unions.map((u) => (unseen.has(u.aId) || unseen.has(u.bId) ? { ...u, startDate: '', endDate: '', endKind: '' as const, place: '', placeId: null } : u))
  // A tie to someone hidden, a sensitive one, or one an editor kept back is not there at all, not even as a line.
  const byId = new Map(graph.persons.map((p) => [p.id, p]))
  const tieRules = tieRulesOf(entry)
  const ties = (graph.ties ?? []).filter((t) => tieShownToReaders(t, unseen, byId, tieRules))
  return { ...graph, unions, ties, withPages: graph.withPages?.filter((id) => !unseen.has(id)), persons: graph.persons.map((p) => (unseen.has(p.id) ? hidden.get(p.id) ?? maskPerson(p) : scrub(p))) }
}

/** A link to one branch does not say the rest exists: those people are gone, not masked. */
export function getGraph(actor: Actor): Graph {
  const graph = maskedGraph(actor)
  const only = actor.guest?.only
  return only ? subgraph(graph, (id) => only.has(id)) : graph
}

// A saved layout may still refer to deleted people, so filter it by who is present and visible.
export function visiblePersonIds(actor: Actor) {
  return new Set(wholeGraph().graph.persons.filter((p) => !hiddenFor(actor, p)).map((p) => p.id))
}

/** Everyone masked for this person. */
export function hiddenPeople(actor: Actor) {
  const hidden = new Set<string>()
  if (seesOnlyPublic(actor)) for (const p of wholeGraph().graph.persons) if (hiddenFor(actor, p)) hidden.add(p.id)
  return hidden
}

/** Whether a story is one this viewer may know of: a reader is told of none kept for the editors, and none about or told by someone hidden from them. */
export function seesStory(actor: Actor, story: { keepPrivate: boolean }, linked: string[], hidden = hiddenPeople(actor)) {
  return !seesOnlyPublic(actor) || (!story.keepPrivate && !linked.some((id) => hidden.has(id)))
}

/** Whether this person may know that someone has a card open. Asked often, so it builds no graph. */
export function canSeePerson(actor: Actor, id: string) {
  if (!seesOnlyPublic(actor)) return true
  const entry = wholeGraph()
  return !maskedOf(entry).has(id) || id === actor.personId
}

// Also used by the live handshake. Reading the stamp does not build a graph.
export function graphTag(actor: Actor) {
  const stamp = dataStamp()
  return stamp ? `"${BOOT}.${stamp}.${seesOnlyPublic(actor) ? `r${actor.personId}${actor.guest ? `.${actor.userId}.${actor.guest.only?.size}` : ''}` : 'all'}"` : null
}

/** The graph as sent to a page, with a tag that lets an unchanged one travel as a short "not modified". */
export function graphForPage(actor: Actor): { etag: string | null; body: () => string } {
  const entry = wholeGraph()
  // It never carries the markers and relationship lines an agent is not sent through the tools (health, sensitive, editors only).
  if (isAgent(actor)) {
    const tag = graphTag(actor)
    return { etag: tag && `${tag.slice(0, -1)}.agent"`, body: () => JSON.stringify(graphForModel(getGraph(actor))) }
  }
  const etag = graphTag(actor)
  return { etag, body: () => (seesOnlyPublic(actor) ? JSON.stringify(getGraph(actor)) : (entry.json ??= JSON.stringify(entry.graph))) }
}

/**
 * One person as this actor sees them, or undefined. For someone who sees everyone this reads a single row, so a
 * group of changes does not rebuild the whole graph for each step (inside a transaction nothing is cached).
 */
export function findPerson(actor: Actor, id: string): Person | undefined {
  if (seesOnlyPublic(actor) || actor.guest) return getGraph(actor).persons.find((x) => x.id === id)
  const row = getDb().select().from(schema.persons).where(eq(schema.persons.id, id)).get()
  return row ? (PERSON_JSON(row) as Person) : undefined
}

export function getPersonRow(id: string) {
  const p = getDb().select().from(schema.persons).where(eq(schema.persons.id, id)).get()
  if (!p) throw new OpError(404, 'not found')
  return p
}

/** The Places list, as the links are checked against it. */
export const allPlaces = (): Place[] => (statement('select id, name, kind, parent_id as parentId, other_names as otherNames, lat, lon, note, updated_at as updatedAt from places').all() as (Omit<Place, 'otherNames'> & { otherNames: string })[]).map((r) => ({ ...r, otherNames: JSON.parse(r.otherNames ?? '[]') }))
