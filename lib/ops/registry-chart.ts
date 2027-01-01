// Writes that change what the chart, a card's events, the places list and the archives list show. Kept apart from
// registry.ts, which holds the person, link and page writes; the same rules: roles, the draft for a token, one
// history entry for each, and an answer that says what stands now.
import { z } from 'zod'
import type { Fact, Marker } from '../types'
import { OpError } from './core'
import * as genogram from './genogram'
import { def, factDetails, isTemp, nameOfReal, personFor, type Def } from './op-defs'
import * as people from './people'
import * as places from './places'
import { tell } from './settings'
import * as views from './views'
import { lostInFact, taken } from './takes-away'
import { getDb, schema } from '../db'
import { eq } from 'drizzle-orm'

const factPatch = z.strictObject({
  ...factDetails,
  kind: z.string().trim().min(1).max(80).optional(),
  date: z.string().max(60).optional(),
  place: z.string().max(120).optional(),
  note: z.string().max(800).optional(),
  source: z.string().max(300).optional(),
})

/** The fact on a person, or a 404 an agent can read. */
const factOn = (a: Parameters<typeof personFor>[0], personId: string, factId: string) => {
  const p = personFor(a, personId)
  const index = people.factKeys(p.facts).indexOf(factId)
  if (index < 0) throw new OpError(404, `fact ${factId} not found on this person: ids are in get_person under facts`)
  return { p, fact: p.facts[index], index }
}

/** An archive of the list, or nothing. */
const archiveRow = (id: string) => getDb().select().from(schema.repositories).where(eq(schema.repositories.id, id)).get()

const viewName = (id: string) => (id === views.MAIN_VIEW ? tell('Chart view') : getDb().select({ name: schema.views.name }).from(schema.views).where(eq(schema.views.id, id)).get()?.name ?? id)

export const CHART_OPS: Record<string, Def> = {
  update_fact: def({
    access: 'person.edit',
    description: 'Change one fact or event on a person (a move, a job, a service): its kind, date, place, note, source, fields or participants (people). Only the given fields change; "" clears one. Ids from get_person (facts). A place must be one from list_places with a point to show on the map.',
    input: z.strictObject({ personId: z.string(), factId: z.string(), patch: factPatch }),
    refs: { personId: 'persons' },
    prepare: (a, x) => {
      if (!Object.keys(x.patch).length) throw new OpError(400, 'nothing to change')
      if (!isTemp(x.personId)) factOn(a, x.personId, x.factId)
      return x
    },
    apply: (a, x) => {
      const { p, fact, index } = factOn(a, x.personId, x.factId)
      const next: Fact = { ...fact, ...x.patch }
      // A changed place text no longer means the record the old text was linked to.
      if (x.patch.place !== undefined && x.patch.place !== fact.place) delete next.placeId
      const facts = p.facts.map((f, i) => (i === index ? next : f))
      return { ...people.updatePerson(a, x.personId, { facts }, { facts: p.facts }), factId: people.factKeys(facts)[index] }
    },
    // A participant or a field left out of the lists sent goes from the event.
    takes: (a, x) => {
      if (isTemp(x.personId)) return
      const { fact } = factOn(a, x.personId, x.factId)
      return taken('person.delete_part', lostInFact(fact, { ...fact, ...x.patch }))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.patch.kind ?? tell('Event')}`, details: [x.patch.date, x.patch.place, x.patch.note, x.patch.source].filter((v): v is string => !!v) }),
  }),
  remove_fact: def({
    access: 'person.delete_part',
    description: 'Remove one fact or event from a person. Ids from get_person (facts). One undo brings it back.',
    input: z.strictObject({ personId: z.string(), factId: z.string() }),
    refs: { personId: 'persons' },
    prepare: (a, x) => { if (!isTemp(x.personId)) factOn(a, x.personId, x.factId); return x },
    apply: (a, x) => {
      const { p, index } = factOn(a, x.personId, x.factId)
      return people.updatePerson(a, x.personId, { facts: p.facts.filter((_, i) => i !== index) }, { facts: p.facts })
    },
    describe: (x, c) => {
      const row = isTemp(x.personId) ? null : people.getPersonRow(x.personId)
      const fact = row ? (JSON.parse(row.facts) as Fact[]).find((f) => f.id === x.factId) : undefined
      return { text: `${tell('Delete')}: ${c.name(x.personId)}${fact ? ` · ${fact.kind}` : ''}`, details: fact ? [fact.date, fact.place].filter(Boolean) : [] }
    },
  }),
  delete_place: def({
    access: 'place.delete',
    description: 'Delete a place record. Places inside it move up one level; cards keep the place as written text, but it leaves the map. To fold a duplicate into another place use merge_places instead.',
    input: z.strictObject({ id: z.string() }),
    prepare: (_a, x) => { if (!isTemp(x.id)) places.getPlace(x.id); return x },
    apply: (a, x) => { places.deletePlace(a, x.id); return { ok: true } },
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Place')} «${isTemp(x.id) ? x.id : places.getPlace(x.id).name}»` }),
  }),
  add_archive: def({
    access: 'place.edit',
    description: 'Add an archive or other place where sources are kept (name, address, link, note). Check list_archives first.',
    input: places.repositoryInput.strict(),
    creates: true,
    apply: (a, x) => places.saveRepository(a, null, x),
    describe: (x) => ({ text: `${tell('Archive')}: ${x.name}`, details: [x.address, x.url, x.note].filter(Boolean) }),
  }),
  update_archive: def({
    access: 'place.edit',
    description: 'Change an archive in the list: only the given fields change.',
    input: z.strictObject({ id: z.string(), patch: places.repositoryPatch.strict() }),
    prepare: (_a, x) => {
      if (!Object.keys(x.patch).length) throw new OpError(400, 'nothing to change')
      if (!isTemp(x.id) && !archiveRow(x.id)) throw new OpError(404, `archive ${x.id} not found (list_archives)`)
      return x
    },
    apply: (a, x) => {
      const was = places.listRepositories(a).find((r) => r.id === x.id)
      if (!was) throw new OpError(404, `archive ${x.id} not found (list_archives)`)
      return places.saveRepository(a, x.id, { name: was.name, address: was.address, url: was.url, note: was.note, ...x.patch })
    },
    describe: (x) => ({ text: `${tell('Archive')}: ${x.patch.name ?? x.id}`, details: [x.patch.address, x.patch.url, x.patch.note].filter((v): v is string => !!v) }),
  }),
  delete_archive: def({
    access: 'place.delete',
    description: 'Delete an archive from the list. Sources that named it keep their text.',
    input: z.strictObject({ id: z.string() }),
    prepare: (_a, x) => { if (!isTemp(x.id) && !archiveRow(x.id)) throw new OpError(404, `archive ${x.id} not found (list_archives)`); return x },
    apply: (a, x) => { places.deleteRepository(a, x.id); return { ok: true } },
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Archive')} ${archiveRow(x.id)?.name ?? x.id}` }),
  }),
  create_view: def({
    access: 'view.edit',
    description: 'Save a way of looking at the family chart: a name, a scope (all, ancestors, descendants, hourglass or near, the last four around focusId) and branches folded shut (collapsed: person ids). Optional pins maps person ids to horizontal positions. Changes only what is drawn.',
    input: views.viewInput.extend({ scope: views.viewInput.shape.scope.default('all'), focusId: views.viewInput.shape.focusId.optional(), collapsed: views.viewInput.shape.collapsed.default([]) }).strict(),
    creates: true,
    refs: { focusId: 'persons' },
    apply: (a, x) => views.agentCreateView(a, { ...x, focusId: x.focusId ?? null }),
    describe: (x, c) => ({ text: `${tell('Chart view')}: ${x.name}`, details: [x.scope, x.focusId && c.name(x.focusId)].filter((v): v is string => !!v) }),
  }),
  update_view: def({
    access: 'view.edit',
    description: 'Rename a saved chart view or point it at another person, scope or set of folded branches (list_views). Only the given fields change; cards placed by hand stay. The main chart cannot be changed this way.',
    input: z.strictObject({ id: z.string(), patch: views.viewPatch }),
    apply: (a, x) => { views.agentUpdateView(a, x.id, x.patch); return { id: x.id } },
    describe: (x, c) => ({ text: `${tell('Chart view')}: ${x.patch.name ?? viewName(x.id)}`, details: [x.patch.scope, x.patch.focusId && c.name(x.patch.focusId)].filter((v): v is string => !!v) }),
  }),
  delete_view: def({
    access: 'view.delete',
    description: 'Delete a saved chart view (list_views). The main chart cannot be deleted. One undo brings it back.',
    input: z.strictObject({ id: z.string() }),
    apply: (a, x) => { views.agentDeleteView(a, x.id); return { ok: true } },
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Chart view')} ${viewName(x.id)}` }),
  }),
  set_card_position: def({
    access: 'view.edit',
    description: 'Place one card by hand on the chart: x is its horizontal position as list_views shows it in pins; null puts that card back where the layout puts it. viewId is main by default. The family links do not change.',
    input: z.strictObject({ personId: z.string(), x: z.number().nullable(), viewId: z.string().default(views.MAIN_VIEW) }),
    refs: { personId: 'persons' },
    apply: (a, x) => { personFor(a, x.personId); views.agentPinCard(a, x.viewId, x.personId, x.x); return { ok: true } },
    describe: (x, c) => ({ text: `${tell('Chart view')}: ${c.name(x.personId)}`, details: [x.x === null ? tell('Put the cards back in place') : String(x.x)] }),
  }),
  reset_card_positions: def({
    access: 'view.edit',
    description: 'Put every card back where the layout puts it ("Put the cards back in place"): forgets cards placed by hand in one view (main by default). The family links do not change.',
    input: z.strictObject({ viewId: z.string().default(views.MAIN_VIEW) }),
    // Each card was placed by hand, one by one.
    takes: (_a, x) => taken('view.delete', views.pinnedIn(x.viewId).map(nameOfReal)),
    apply: (a, x) => { views.agentClearPins(a, x.viewId); return { ok: true } },
    describe: (x) => ({ text: `${tell('Chart view')}: ${viewName(x.viewId)}`, details: [tell('Put the cards back in place')] }),
  }),
  reorder_markers: def({
    access: 'genogram.edit',
    description: 'Put the genogram markers of one person in a new order (the order they are drawn around the card). markerIds must name every marker the person has, once each; ids from get_person.',
    input: z.strictObject({ personId: z.string(), markerIds: z.array(z.string().max(40)).min(1).max(60) }),
    refs: { personId: 'persons' },
    prepare: (a, x) => {
      if (isTemp(x.personId)) return x
      const have = (personFor(a, x.personId).markers ?? []) as Marker[]
      const same = x.markerIds.length === have.length && new Set(x.markerIds).size === have.length && have.every((m) => x.markerIds.includes(m.id))
      if (!same) throw new OpError(400, `markerIds must list each of the person's ${have.length} markers once; use get_person`)
      return x
    },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      const list = (p.markers ?? []) as Marker[]
      return people.updatePerson(a, x.personId, { markers: x.markerIds.map((id: string) => list.find((m) => m.id === id)!) }, { markers: list })
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('Order of genogram markers')}` }),
  }),
  reorder_marker_kinds: def({
    access: 'genogram.edit',
    description: "Put the archive's own marker kinds in a new order in the picker (ids from list_markers, own kinds). Kinds left out keep their place after the named ones. Changes no card.",
    input: z.strictObject({ ids: z.array(z.string().max(60)).min(1).max(500) }),
    prepare: (_a, x) => {
      const own = new Set(genogram.ownMarkerKinds().filter((k) => !k.builtin).map((k) => k.id))
      const bad = x.ids.find((id: string) => !own.has(id))
      if (bad) throw new OpError(404, `marker kind ${bad} is not one of the archive's own kinds (list_markers)`)
      return x
    },
    apply: (a, x) => { genogram.orderMarkerKinds(a, x.ids); return { ok: true } },
    describe: () => ({ text: tell('Order of genogram markers') }),
  }),
}


