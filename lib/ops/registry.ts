// Every write that the UI, REST and MCP can make, described once. A token's writes wait in
// a draft for a person to accept; everyone else's apply at once.
import { eq,  } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { parseFamilyText, planFamilyText, type PlannedOp } from '../textformat'
import * as claims from '../claims'
import { personName, type Certainty, type ParentKind, type UnionEnd, type UnionKind } from '../types'
import { newId, OpError, rollbackTo, undo, undoPart, type Actor } from './core'
import { importGedcom } from './gedcom'
import { caseFiles, importCase } from './kinship-case'
import * as media from './media'
import * as pages from './pages'
import * as places from './places'
import * as stories from './stories'
import * as people from './people'
import { assertAgentKeepsVisibility } from './privacy'
import * as chronicle from './chronicle'
import { cardsWith, checkMarkers, deleteMarkerKind, kindPatch, ownMarkerKinds, saveMarkerKind } from './genogram'
import { checkMarkerImage, MARKER_IMAGE_TYPES, MARKER_IMAGE_URL_MAX } from '../marker-image'
import { catalogueMarker, MARKER_CATEGORIES, MARKER_COLORS, OWN_CATEGORY } from '../genogram'
import type { Marker } from '../types'
import { normaliseTie, tieDef, tieYears } from '../genogram-ties'
import * as ties from './ties'
import { CHART_OPS } from './registry-chart'
import { PLACE_KINDS } from '../places'
import { archiveLang, say, sayDate, sayRange, tell } from './settings'
import { certainty, personInput, claimField, sourceInput, relationType, agentCreate, agentPatch, relationInput, box, blocks, markdown, type Def, def, personFor, isAgent, isTemp, assertLink, assertPlanSound, assertSpouses, checkNewPerson, checkPatch, withVersions, assertVersion, pageContent, FIELD, REL, nameOfReal, pageName } from './op-defs'

/** What a place change says to the person accepting it. */
const placeDetails = (p: { kind?: string; otherNames?: { name: string; years?: string }[]; lat?: number | null; lon?: number | null; note?: string }) => [
  p.kind,
  p.otherNames?.length ? `${tell('Other and older names')}: ${p.otherNames.map((n) => (n.years ? `${n.name} (${n.years})` : n.name)).join(', ')}` : '',
  p.lat != null && p.lon != null ? `${p.lat}, ${p.lon}` : '',
  p.note,
].filter((x): x is string => !!x)

/** The archive's own words for a kind of place ("Город", "Деревня"), whichever language the model wrote it in: "town" must not become a second kind next to "Город". */
const KIND_WORDS: Record<string, string> = { village: 'Деревня', hamlet: 'Деревня', farm: 'Деревня', 'large village': 'Село', settlement: 'Посёлок', 'urban-type settlement': 'Посёлок', town: 'Город', city: 'Город', parish: 'Приход', volost: 'Волость', county: 'Уезд', uyezd: 'Уезд', governorate: 'Губерния', province: 'Губерния', gubernia: 'Губерния', district: 'Район', region: 'Область', oblast: 'Область', state: 'Область', country: 'Страна', nation: 'Страна' }
const placeKind = (raw: string) => { const k = raw.trim().toLowerCase().replace(/ё/g, 'е'); return PLACE_KINDS.find((w) => w.toLowerCase().replace(/ё/g, 'е') === k) ?? KIND_WORDS[k] ?? raw }

const chronicleVersion = (_actor: unknown, x: { key: string; seen?: number | null }) => {
  const current = chronicle.entryVersion(x.key)
  if (current !== null && x.seen === undefined) throw new OpError(428, 'A version is required: read the entry and pass its updatedAt')
  return { ...x, seen: x.seen === undefined ? null : x.seen }
}

/** A marker kind in the archive's words: the catalogue's label translated, or the archive's own as typed. */
const markerName = (kind: string) => {
  const own = catalogueMarker(kind)
  if (own) return tell(own.label)
  return ownMarkerKinds().find((k) => k.id === kind)?.label ?? kind
}

/** A marker group in the archive's words. */
const categoryName = (id: string | undefined) => { if (!id) return ''; const c = MARKER_CATEGORIES.find((x) => x.id === id); return c ? tell(c.label) : id === OWN_CATEGORY ? tell('Own markers') : id }

/** One of the archive's own marker kinds, or a 404 an agent can read. */
const ownKindOr404 = (id: string) => {
  const own = ownMarkerKinds().find((k) => k.id === id && !k.builtin)
  if (!own) throw new OpError(404, `marker kind ${id} not found among the archive's own kinds (list_markers)`)
  return own
}

/** The fields of a marker kind an agent may set: its words, group, a Lucide icon, a colour and an uploaded picture. */
const kindWords = {
  label: z.string().trim().min(1).max(40),
  description: z.string().trim().max(140).optional(),
  category: z.string().max(40).optional().describe(`A category from list_markers; ${OWN_CATEGORY} by default`),
  color: z.enum(MARKER_COLORS).optional(),
  icon: z.string().trim().max(60).optional().describe('A Lucide icon name, such as flower-2'),
  image: z.string().max(MARKER_IMAGE_URL_MAX).nullable().optional().describe('Badge picture drawn instead of icon: a data URI, or bare base64 with imageType. PNG, SVG or WebP, up to 64 KB, no scripts. null removes it.'),
  imageType: z.enum(MARKER_IMAGE_TYPES).optional(),
}

/** The picture as the screen stores it (a data URI), checked by the rules the screen uses; `imageType` is folded in. */
function withPicture<T extends { image?: string | null; imageType?: string }>(x: T): Omit<T, 'imageType'> {
  const { imageType, ...rest } = x
  if (rest.image === undefined || rest.image === null) {
    if (imageType) throw new OpError(400, 'imageType needs an image')
    return rest
  }
  const image = rest.image.startsWith('data:') ? rest.image : imageType ? `data:${imageType};base64,${rest.image.trim()}` : ''
  if (!image) throw new OpError(400, 'send image as a data URI (data:image/png;base64,…) or as base64 with imageType')
  const check = checkMarkerImage(image)
  if (!check.ok) throw new OpError(400, check.reason === 'size' ? 'the icon file is larger than 64 KB' : check.reason === 'type' ? 'an icon must be a PNG, SVG or WebP file' : 'the icon file is not a usable PNG, SVG or WebP image (an SVG may hold no scripts)')
  return { ...rest, image }
}

/** What a picture change says to the person accepting it, never the bytes. */
const pictureText = (x: { image?: string | null; imageType?: string }) => {
  if (x.image === undefined) return ''
  if (x.image === null) return `${tell('Icon')}: ${tell('Remove')}`
  try {
    const url = withPicture(x).image as string
    const r = checkMarkerImage(url)
    return r.ok ? `${tell('Icon')}: ${r.type === 'image/svg+xml' ? 'SVG' : r.type.slice(6).toUpperCase()}, ${Math.max(1, Math.round(r.bytes / 1024))} KB` : tell('Icon')
  } catch { return tell('Icon') }
}

/** A kind's words checked before a draft is queued, as saveMarkerKind will check them, with a category the picker knows. */
function checkKindWords(x: { category?: string }) {
  if (x.category !== undefined && x.category !== OWN_CATEGORY && !MARKER_CATEGORIES.some((c) => c.id === x.category)) throw new OpError(400, `unknown category ${x.category}: use one from list_markers, or ${OWN_CATEGORY}`)
  kindPatch.parse(x)
}

/** Who may see a card or a marker is a person's choice on the card: an agent cannot send it, over MCP or REST alike. */
function noAgentPrivacy(a: Actor, person: Record<string, unknown> | undefined) {
  if (!isAgent(a) || !person) return
  if (person.keepPrivate !== undefined) throw new OpError(403, 'an agent cannot choose who sees a card; an editor sets it on the card')
  if (person.markers !== undefined) throw new OpError(403, 'an agent changes markers one at a time with add_marker, update_marker and remove_marker; who sees a marker is set on the card')
}

/** The marker on a person, or a 404 an agent can read. */
const markerOn = (a: Actor, personId: string, markerId: string) => {
  const p = personFor(a, personId)
  const list = (p.markers ?? []) as Marker[]
  const m = list.find((x) => x.id === markerId)
  if (!m) throw new OpError(404, `marker ${markerId} not found on this person`)
  return { list, m }
}

/** A chronicle entry's title in the archive's language, or the first one it has. */
const entryTitle = (title: Record<string, string | undefined> | undefined) => (title ? title[archiveLang()] ?? Object.values(title).find(Boolean) ?? '' : '')

/** A relationship kind in the archive's words, as markerName. */
const tieName = (kind: string) => {
  const def = tieDef(kind)
  if (def) return tell(def.label)
  return ties.tieKindRows().find((k) => k.id === kind)?.label || kind
}

/** "A → B: Conflict, 1960–1975": who, which way, what, when. */
const tieText = (t: { aId: string; bId: string; kind: string; direction?: string; from?: string; to?: string }, name: (id: string) => string) => {
  const n = normaliseTie({ aId: t.aId, bId: t.bId, kind: t.kind, direction: t.direction as 'forward' | 'mutual' | 'backward' | undefined })
  return `${name(n.aId)} ${n.direction === 'forward' ? '→' : '↔'} ${name(n.bId)}: ${[tieName(t.kind), tieYears(t)].filter(Boolean).join(', ')}`
}

const tieRowOr404 = (id: string) => {
  const row = getDb().select().from(schema.ties).where(eq(schema.ties.id, id)).get()
  if (!row) throw new OpError(404, `relationship ${id} not found`)
  return ties.tieOfRow(row)
}

/** Who may see a relationship line is chosen by a person on the card, never by a token or the assistant (also over REST). */
function noAgentVisibility(a: Actor, x: { visibility?: unknown }) {
  if (isAgent(a) && x.visibility !== undefined) throw new OpError(403, 'an agent cannot choose who sees a relationship; an editor sets it on the card')
}

export const OPS: Record<string, Def> = {
  chronicle_put: def({
    risk: 'write',
    description: 'Create or replace a dated chronicle entry.',
    input: z.object({ key: z.string().max(80).regex(chronicle.KEY), entry: chronicle.entryInput, seen: z.number().nullable().optional() }),
    agentInput: z.object({ key: z.string().describe('Lowercase words joined by hyphens'), seen: z.number().optional().describe('Existing entry updatedAt; required to replace it'), entry: z.record(z.string(), z.unknown()).describe('Entry: from date and title by language; optional to, body, link, namesPeople, lead, people and shape. See chronicle API docs.') }),
    prepare: chronicleVersion,
    apply: (a, x) => chronicle.putEntry(a, x.key, x.entry, x.seen),
    describe: (x) => ({ text: `${tell('Chronicle')}: ${entryTitle(x.entry?.title) || x.key}`, details: [sayRange(x.entry?.from, x.entry?.to), x.key] }),
  }),
  chronicle_delete: def({
    risk: 'danger',
    description: 'Delete a chronicle entry.',
    input: z.object({ key: z.string().max(80).regex(chronicle.KEY), seen: z.number().nullable().optional() }),
    prepare: chronicleVersion,
    apply: (a, x) => chronicle.deleteEntry(a, x.key, x.seen),
    describe: (x) => {
      const row = getDb().select({ title: schema.chronicle.title }).from(schema.chronicle).where(eq(schema.chronicle.key, x.key)).get()
      return { text: `${tell('Delete')}: ${tell('Chronicle')} «${(row && entryTitle(JSON.parse(row.title))) || x.key}»` }
    },
  }),
  create_person: def({
    risk: 'write',
    description: 'Create a person, optionally linked to someone at once.',
    input: z.object({ person: personInput, relation: relationInput.optional(), notDuplicate: z.boolean().optional() }),
    agentInput: z.object({ person: agentCreate, relation: relationInput.optional(), notDuplicate: z.boolean().optional().describe('Only after the person said this is someone new') }),
    creates: true,
    prepare: (a, x) => { noAgentPrivacy(a, x.person); return checkNewPerson(a, x) },
    apply: (a, x) => people.createPerson(a, x.person, x.relation),
    describe: (x, c) => ({
      text: `${tell('Add')}: ${[x.person.givenName, x.person.surname].filter(Boolean).join(' ')}`,
      details: [x.person.birthDate && `${tell('Date of birth')}: ${sayDate(x.person.birthDate)}`, x.person.deathDate && `${tell('Date of death')}: ${sayDate(x.person.deathDate)}`, x.relation && `${tell(REL[x.relation.type])} — ${c.name(x.relation.to)}`].filter(Boolean),
    }),
  }),
  update_person: def({
    risk: 'write',
    description: 'Change fields of a person. Only the given fields change. Add a fact with add_fact: facts replaces the list.',
    // `seen`: each field as the editor last saw it, so a relative's edit made meanwhile is not lost.
    input: z.object({ id: z.string(), patch: personInput, seen: z.record(z.string(), z.unknown()).optional() }),
    agentInput: z.object({ id: z.string(), patch: agentPatch }),
    refs: { id: 'persons' },
    prepare: (a, x) => { noAgentPrivacy(a, x.patch); checkPatch(a, x.id, x.patch); return x },
    apply: (a, x) => people.updatePerson(a, x.id, isAgent(a) ? withVersions(personFor(a, x.id), x.patch) : x.patch, x.seen),
    describe: (x, c) => {
      const cur = x.id.startsWith('tmp_') ? null : people.getPersonRow(x.id) as Record<string, unknown>
      return { text: c.name(x.id), details: Object.entries(x.patch).map(([k, v]) => `${tell(FIELD[k] ?? k)}: ${cur?.[k] ?? ''} → ${v}`) }
    },
  }),
  add_fact: def({
    risk: 'write',
    description: 'Add one fact, keeping the others: a move, a job, a service. Its place must be one in list_places with a point, or it stays off the map.',
    input: z.object({
      personId: z.string(),
      fact: z.strictObject({
        kind: z.string().max(80).min(1, 'say what happened: "Occupation", "Move", "Service"'),
        date: z.string().max(60).default(''), place: z.string().max(120).default(''), note: z.string().max(800).default(''), source: z.string().max(300).optional(),
      }),
    }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      const fact = { ...x.fact, id: newId() }
      // Appended to the list as it stands, merged as a card edit is, so a fact added meanwhile stays.
      return { ...people.updatePerson(a, x.personId, { facts: [...p.facts, fact] }, { facts: p.facts }), factId: fact.id }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.fact.kind}`, details: [x.fact.date, x.fact.place, x.fact.note].filter(Boolean) }),
  }),
  add_marker: def({
    risk: 'write',
    description: 'Add one genogram marker to a person, keeping the others. Kind ids: list_markers.',
    input: z.object({
      personId: z.string(),
      marker: z.strictObject({
        kind: z.string().min(1).max(80),
        note: z.string().max(800).optional(), from: z.string().max(60).optional(), to: z.string().max(60).optional(),
        source: z.string().max(300).optional(), certainty: certainty.optional(),
      }),
    }),
    refs: { personId: 'persons' },
    prepare: (_a, x) => { checkMarkers([{ id: 'new', ...x.marker }], { was: [] }); return x },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      const marker = { ...x.marker, id: newId() }
      // Appended to the list as it stands, merged as a card edit is, so a marker added meanwhile stays.
      return { ...people.updatePerson(a, x.personId, { markers: [...(p.markers ?? []), marker] }, { markers: p.markers ?? [] }), markerId: marker.id }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${markerName(x.marker.kind)}`, details: [sayRange(x.marker.from, x.marker.to), x.marker.note, x.marker.source].filter(Boolean) }),
  }),
  update_marker: def({
    risk: 'write',
    description: 'Change one genogram marker on a person: years, note, source, certainty. Only the given fields change; "" clears one. Ids from get_person.',
    input: z.strictObject({
      personId: z.string(), markerId: z.string(),
      from: z.string().max(60).optional(), to: z.string().max(60).optional(), note: z.string().max(800).optional(),
      source: z.string().max(300).optional(), certainty: z.enum(['', 'documented', 'family', 'assumed']).optional(),
    }),
    refs: { personId: 'persons' },
    prepare: (a, x) => {
      const { personId, markerId, ...patch } = x
      if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
      if (!isTemp(personId)) markerOn(a, personId, markerId)
      return x
    },
    apply: (a, { personId, markerId, ...patch }) => {
      const { list, m } = markerOn(a, personId, markerId)
      // An empty value clears the field; the kind, the id and who may see it are kept as they were.
      const next = Object.fromEntries(Object.entries({ ...m, ...patch }).filter(([, v]) => v !== '' && v !== undefined)) as unknown as Marker
      return { ...people.updatePerson(a, personId, { markers: list.map((x) => (x.id === markerId ? next : x)) }, { markers: list }), markerId }
    },
    describe: (x, c) => {
      const row = isTemp(x.personId) ? null : people.getPersonRow(x.personId)
      const was = row ? (JSON.parse(row.markers) as Marker[]).find((m) => m.id === x.markerId) : undefined
      // The years as they will read, so "1925" is not taken for a start when it is the end.
      const from = x.from ?? was?.from ?? '', to = x.to ?? was?.to ?? ''
      const years = (x.from !== undefined || x.to !== undefined) && (from || to) ? sayRange(from, to) : ''
      return { text: `${c.name(x.personId)}${was ? `: ${markerName(was.kind)}` : ''}`, details: [years, x.note, x.source, x.certainty].filter(Boolean) }
    },
  }),
  create_marker_kind: def({
    risk: 'write',
    description: "Add a marker kind of the archive's own, for add_marker; image may give it an uploaded picture. Readers do not see it until a person opens it in Settings.",
    input: z.strictObject(kindWords),
    creates: true,
    prepare: (_a, x) => { const v = withPicture(x); checkKindWords(v); return v },
    // Sensitive whoever asks: nobody knows yet what a new kind will be used for (see kindInput).
    apply: (a, x) => saveMarkerKind(a, null, { ...x, sensitive: true }),
    describe: (x) => ({ text: `${tell('Genogram marker')}: ${x.label}`, details: [categoryName(x.category), x.description, pictureText(x), tell('Hidden from readers')].filter(Boolean) }),
  }),
  update_marker_kind: def({
    risk: 'write',
    description: 'Change the words, category, icon, uploaded picture (image) or colour of an own marker kind. hidden true takes any kind out of the picker (markers on cards stay), false offers it again.',
    // Who sees a kind's markers (sensitive) is left out: only a person opens a kind to readers, in Settings.
    input: z.strictObject({ id: z.string(), ...kindWords, label: kindWords.label.optional(), hidden: z.boolean().optional() }),
    prepare: (a, x) => {
      const { id, ...asked } = x
      const patch = withPicture(asked)
      if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
      if (catalogueMarker(id)) {
        if (Object.keys(patch).some((k) => k !== 'hidden')) throw new OpError(400, 'a catalogue kind can only be hidden or offered again (hidden); its words belong to the app')
        return x
      }
      ownKindOr404(id)
      checkKindWords(patch)
      return { id, ...patch }
    },
    apply: (a, { id, ...patch }) => saveMarkerKind(a, id, patch),
    describe: (x) => ({
      text: `${tell('Genogram marker')}: ${markerName(x.id)}`,
      details: [
        x.label !== undefined && `${tell('Title_name')}: ${x.label}`, x.description, x.category && `${tell('Category')}: ${categoryName(x.category)}`,
        x.icon && `${tell('Icon')}: ${x.icon}`, pictureText(x), x.color && `${tell('Color')}: ${x.color}`,
        x.hidden !== undefined && (x.hidden ? tell('Leaves the list when adding') : tell('Back in the list when adding')),
      ].filter(Boolean) as string[],
    }),
  }),
  delete_marker_kind: def({
    risk: 'danger',
    description: 'Delete an own marker kind. Every card loses that marker in the same change; one undo brings all back. Hide a catalogue kind with update_marker_kind.',
    input: z.object({ id: z.string() }),
    prepare: (_a, x) => { ownKindOr404(x.id); return x },
    apply: (a, x) => deleteMarkerKind(a, x.id),
    // Whoever allows it reads how many cards lose the marker, not only the kind's name.
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Genogram marker')} «${markerName(x.id)}»`, details: [`${tell('Cards that lose this marker')}: ${cardsWith(x.id).length}`] }),
  }),
  remove_marker: def({
    risk: 'write',
    description: 'Remove one genogram marker from a person; ids from get_person.',
    input: z.object({ personId: z.string(), markerId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      if (!(p.markers ?? []).some((m) => m.id === x.markerId)) throw new OpError(404, `marker ${x.markerId} not found on this person`)
      return people.updatePerson(a, x.personId, { markers: (p.markers ?? []).filter((m) => m.id !== x.markerId) }, { markers: p.markers ?? [] })
    },
    describe: (x, c) => {
      const row = x.personId.startsWith('tmp_') ? null : people.getPersonRow(x.personId)
      const kind = row ? (JSON.parse(row.markers) as { id: string; kind: string }[]).find((m) => m.id === x.markerId)?.kind : undefined
      return { text: `${tell('Delete')}: ${c.name(x.personId)}${kind ? ` · ${markerName(kind)}` : ''}` }
    },
  }),
  add_tie: def({
    risk: 'write',
    description: 'Add a relationship line between two people (close, cut off, conflict, care). Kinds: list_tie_kinds. direction, seen from aId: forward, backward or mutual.',
    input: ties.tieInput,
    // Who may see a line is an editor's choice on the card, as it is for markers: an agent cannot open one to readers.
    agentInput: ties.tieInput.omit({ visibility: true }).strict(),
    refs: { aId: 'persons', bId: 'persons' },
    prepare: (a, x: ties.TieInput) => { noAgentVisibility(a, x); ties.checkTie(normaliseTie(x)); return x },
    apply: (a, x) => ties.addTie(a, x),
    describe: (x, c) => ({ text: tieText(x, c.name), details: [x.note, x.source].filter(Boolean) }),
  }),
  update_tie: def({
    risk: 'write',
    description: 'Change a relationship line; only the given fields change, "" clears certainty. Ids from get_person.',
    input: ties.tiePatch.extend({ id: z.string() }),
    agentInput: ties.tiePatch.omit({ visibility: true }).extend({ id: z.string() }).strict(),
    prepare: (a, x: z.infer<typeof ties.tiePatch> & { id: string }) => {
      noAgentVisibility(a, x)
      const { id, ...patch } = x
      if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
      const was = tieRowOr404(id)
      ties.checkTie(normaliseTie({ ...was, ...patch, direction: patch.direction ?? was.direction }))
      return x
    },
    apply: (a, { id, ...patch }) => ties.updateTie(a, id, patch),
    describe: (x) => {
      const row = getDb().select().from(schema.ties).where(eq(schema.ties.id, x.id)).get()
      const was = row ? ties.tieOfRow(row) : null
      return { text: was ? tieText({ ...was, ...x, direction: x.direction ?? was.direction }, nameOfReal) : x.id, details: [x.note, x.source].filter(Boolean) }
    },
  }),
  remove_tie: def({
    risk: 'write',
    description: 'Remove a relationship line; ids from get_person.',
    input: z.object({ id: z.string() }),
    prepare: (_a, x) => { tieRowOr404(x.id); return x },
    apply: (a, x) => ties.removeTie(a, x.id),
    describe: (x) => {
      const row = getDb().select().from(schema.ties).where(eq(schema.ties.id, x.id)).get()
      return { text: `${tell('Delete')}: ${row ? tieText(ties.tieOfRow(row), nameOfReal) : x.id}` }
    },
  }),
  set_tie_kind_hidden: def({
    risk: 'write',
    description: 'Hide a relationship kind from the add_tie list (hidden true) or offer it again. Drawn lines keep their kind.',
    input: z.object({ id: z.string(), hidden: z.boolean() }),
    prepare: (_a, x) => { if (!tieDef(x.id)) throw new OpError(404, `relationship kind ${x.id} not found (list_tie_kinds)`); return x },
    apply: (a, x) => ties.setTieKindHidden(a, x.id, x.hidden),
    describe: (x) => ({ text: `${tell('Relationship_tie')}: ${tieName(x.id)}`, details: [(x.hidden ? tell('Leaves the list when adding') : tell('Back in the list when adding'))] }),
  }),
  update_people: def({
    risk: 'danger',
    description: 'Change several people as one change, undone all at once. Use this instead of many update_person calls, and only after the person agreed to the whole list.',
    input: z.object({ changes: z.array(z.object({ id: z.string(), patch: personInput })).min(1).max(200) }),
    agentInput: z.object({ changes: z.array(z.object({ id: z.string(), patch: z.record(z.string(), z.unknown()).describe('Fields as in update_person') })).min(1).max(200) }),
    bulk: true,
    trustable: true,
    expand: (a, x) => {
      if (new Set(x.changes.map((c: { id: string }) => c.id)).size !== x.changes.length) throw new OpError(400, 'the same person is listed twice')
      // Every bad entry is reported at once, so a list is fixed in one go rather than one error at a time.
      const bad: string[] = []
      for (const c of x.changes) {
        try {
          agentPatch.parse(c.patch)
          if (!isTemp(c.id)) personFor(a, c.id)
          checkPatch(a, c.id, c.patch)
        } catch (e) {
          bad.push(`${c.id}: ${e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ') : (e as Error).message}`)
        }
      }
      if (bad.length) throw new OpError(400, `nothing was changed; ${bad.length} of ${x.changes.length} entries are wrong: ${bad.join(' | ')}`)
      return x.changes.map((c: { id: string; patch: unknown }) => ({ op: 'update_person', args: c }) as PlannedOp)
    },
    summary: (x) => `${say('Bulk change')}: ${x.changes.length}`,
    apply: () => { throw new OpError(500, 'update_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  add_fact_to_people: def({
    risk: 'danger',
    description: 'Add the same fact to several people as one change, undone all at once: one confirmation for the whole list. Use it instead of many add_fact calls, and only after the person agreed to the list. Each person keeps their other facts.',
    input: z.object({
      personIds: z.array(z.string()).min(1).max(200),
      fact: z.strictObject({
        kind: z.string().max(80).min(1, 'say what happened: "Occupation", "Move", "Service"'),
        date: z.string().max(60).default(''), place: z.string().max(120).default(''), note: z.string().max(800).default(''), source: z.string().max(300).optional(),
      }),
    }),
    bulk: true,
    trustable: true,
    expand: (a, x) => {
      if (new Set(x.personIds).size !== x.personIds.length) throw new OpError(400, 'the same person is listed twice')
      for (const id of x.personIds) if (!isTemp(id)) personFor(a, id)
      return x.personIds.map((personId: string) => ({ op: 'add_fact', args: { personId, fact: x.fact } }) as PlannedOp)
    },
    summary: (x) => `${say('Add a fact')}: ${x.fact.kind} × ${x.personIds.length}`,
    apply: () => { throw new OpError(500, 'add_fact_to_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  delete_people: def({
    risk: 'danger',
    description: 'Delete several people (up to 200) as one change: one confirmation, one history entry, one undo. Each goes with their links, pages and photo tags, as delete_person does.',
    input: z.object({ ids: z.array(z.string()).min(1).max(200) }),
    bulk: true,
    trustable: true,
    expand: (a, x) => {
      if (new Set(x.ids).size !== x.ids.length) throw new OpError(400, 'the same person is listed twice')
      const bad = x.ids.filter((id: string) => { try { if (!isTemp(id)) personFor(a, id); return false } catch { return true } })
      if (bad.length) throw new OpError(404, `nothing was deleted; not found: ${bad.join(', ')}`)
      return x.ids.map((id: string) => ({ op: 'delete_person', args: { id } }) as PlannedOp)
    },
    summary: (x) => `${say('Delete person')} × ${x.ids.length}`,
    apply: () => { throw new OpError(500, 'delete_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  link_people: def({
    risk: 'danger',
    description: 'Make existing people children of one parent, or of a couple, in one change and one undo: son or daughter is chosen by each child\'s sex (a child whose sex is unknown is named in the error, nothing is linked). Use it instead of many add_relation calls.',
    input: z.object({ parentId: z.string(), otherParentId: z.string().nullish(), childIds: z.array(z.string()).min(1).max(100), kind: z.enum(['birth', 'adopted', 'foster', 'step']).optional() }),
    bulk: true,
    trustable: true,
    expand: (a, x) => {
      const ops: PlannedOp[] = []
      const bad: string[] = []
      for (const id of x.childIds as string[]) {
        const child = isTemp(id) ? null : personFor(a, id)
        const type = child?.sex === 'M' ? 'son' : child?.sex === 'F' ? 'daughter' : null
        if (!type) { bad.push(`${id}${child ? ` (${personName(child as never)})` : ''}: sex unknown`); continue }
        ops.push({ op: 'add_relation', args: { type, to: x.parentId, other: id, otherParentId: x.otherParentId ?? null, ...(x.kind ? { kind: x.kind } : {}) } } as PlannedOp)
      }
      if (bad.length) throw new OpError(400, `nothing was linked; set the sex first of: ${bad.join('; ')}`)
      return ops
    },
    summary: (x) => `${say('Add a link')} × ${x.childIds.length}`,
    apply: () => { throw new OpError(500, 'link_people is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  delete_person: def({
    risk: 'danger',
    description: 'Delete a person with their relations, pages and photo tags. Can be undone.',
    input: z.object({ id: z.string() }),
    refs: { id: 'persons' },
    apply: (a, x) => people.deletePerson(a, x.id),
    describe: (x, c) => ({ text: `${tell('Delete person')}: ${c.name(x.id)}` }),
  }),
  add_relation: def({
    risk: 'write',
    description: 'Link two existing people: `other` becomes the father, mother, son, daughter or spouse of `to`.',
    input: z.object({
      type: relationType, to: z.string(), other: z.string(), otherParentId: z.string().nullish(),
      kind: z.enum(['birth', 'adopted', 'foster', 'step']).optional(), certainty: certainty.optional(),
      unionKind: z.enum(['marriage', 'civil']).optional(), startDate: z.string().optional(), endDate: z.string().optional(), endKind: z.enum(['divorced', 'separated', 'widowed']).optional(),
    }),
    refs: { to: 'persons', other: 'persons' },
    prepare: (a, x) => {
      if (!isAgent(a) || isTemp(x.to) || isTemp(x.other)) return x
      if (x.to === x.other) throw new OpError(400, x.type === 'spouse' ? 'a person cannot be their own spouse' : x.type === 'father' || x.type === 'mother' ? 'a person cannot be their own parent' : 'a person cannot be their own child')
      const other = personFor(a, x.other)
      personFor(a, x.to)
      if (x.type === 'spouse') {
        if (people.getGraph(a).unions.some((u) => (u.aId === x.to && u.bId === x.other) || (u.aId === x.other && u.bId === x.to))) throw new OpError(409, 'already married, nothing changed: they are already spouses. Use update_relation to change the dates or the state')
        assertSpouses(a, x.to, x.other)
      }
      else assertLink(a, x.type, x.to, { id: x.other, sex: other.sex, birthDate: other.birthDate, name: personName(other) }, x.kind)
      if (x.otherParentId && !isTemp(x.otherParentId)) personFor(a, x.otherParentId)
      return x
    },
    apply: (a, x) => people.linkPeople(a, x.type, x.to, x.other, x.otherParentId, { kind: x.kind as ParentKind, certainty: x.certainty as Certainty, unionKind: x.unionKind as UnionKind, startDate: x.startDate, endDate: x.endDate, endKind: x.endKind as UnionEnd | undefined }),
    describe: (x, c) => ({ text: `${c.name(x.other)} — ${tell(REL[x.type])}: ${c.name(x.to)}`, details: [sayDate(x.startDate ?? ''), x.kind && x.kind !== 'birth' && x.kind, x.certainty === 'assumed' && tell('assumption')].filter(Boolean) }),
  }),
  update_relation: def({
    risk: 'write',
    description: 'Change a link: kind, certainty and, for a union, its dates and place. Link ids come from get_person.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string(), kind: z.string().optional(), certainty: certainty.optional(), startDate: z.string().max(60).optional(), endDate: z.string().max(60).optional(), endKind: z.enum(['', 'divorced', 'separated', 'widowed']).optional(), place: z.string().max(120).optional() }),
    prepare: (_a, x) => {
      const { type, id, ...patch } = x
      if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
      const table = type === 'parent' ? schema.parentChild : schema.unions
      if (!getDb().select({ id: table.id }).from(table).where(eq(table.id, id)).get()) throw new OpError(404, `link ${id} not found`)
      if (x.kind && !(type === 'parent' ? ['birth', 'adopted', 'foster', 'step'] : ['marriage', 'civil']).includes(x.kind)) throw new OpError(400, `${x.kind} is not a kind of ${type} link`)
      if (type === 'parent' && (x.startDate !== undefined || x.endDate !== undefined || x.endKind !== undefined || x.place !== undefined)) throw new OpError(400, 'dates and place belong to a union, not a parent link')
      return x
    },
    apply: (a, { type, id, ...patch }) => people.updateRelation(a, type, id, patch),
    describe: (x) => ({ text: `${tell('Link_relation')}: ${[x.kind, x.certainty, sayDate(x.startDate ?? ''), sayDate(x.endDate ?? ''), x.endKind, x.place].filter(Boolean).join(', ')}` }),
  }),
  move_relation: def({
    risk: 'write',
    description: 'Move one end of an existing link to another person: `end` is parent or child of a parent link, or a or b of a union. Link ids come from get_person. It is one change, so one undo takes it back.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string(), end: z.enum(['parent', 'child', 'a', 'b']), to: z.string(), also: z.array(z.string()).max(6).optional() }),
    refs: { to: 'persons' },
    apply: (a, x) => people.moveRelation(a, x.type, x.id, x.end, x.to, x.also),
    describe: (x, c) => ({ text: `${tell('Link_relation')}: → ${c.name(x.to)}` }),
  }),
  set_parents: def({
    risk: 'write',
    description: 'Make one or two people the parents of a child, as one change: missing links are added and any other parent link is removed, whatever its kind. [a] makes the child a child of that parent only; [a, b] of both. Links that stay keep their kind. One undo takes it all back.',
    input: z.object({ childId: z.string(), parentIds: z.array(z.string()).min(1).max(2) }),
    refs: { childId: 'persons', parentIds: 'persons' },
    apply: (a, x) => people.setParents(a, x.childId, x.parentIds),
    describe: (x, c) => ({ text: `${c.name(x.childId)} ← ${x.parentIds.map((i: string) => c.name(i)).join(', ')}` }),
  }),
  remove_relation: def({
    risk: 'danger',
    description: 'Remove a link. Link ids come from get_person.',
    input: z.object({ type: z.enum(['parent', 'union']), id: z.string() }),
    apply: (a, x) => people.removeRelation(a, x.type, x.id),
    describe: (x) => {
      const db = getDb()
      const r = x.type === 'parent' ? db.select().from(schema.parentChild).where(eq(schema.parentChild.id, x.id)).get() : db.select().from(schema.unions).where(eq(schema.unions.id, x.id)).get()
      const ids = !r ? [] : 'parentId' in r ? [r.parentId, r.childId] : [r.aId, r.bId]
      return { text: `${tell('Remove relation')}: ${ids.map(nameOfReal).join(' — ')}` }
    },
  }),
  remove_parent_links: def({
    risk: 'danger',
    description: 'Take a child off several parents at once, as one change. Link ids come from get_person.',
    input: z.object({ ids: z.array(z.string()).min(1) }),
    apply: (a, x) => people.removeParentLinks(a, x.ids),
    describe: (x) => ({ text: `${tell('Remove relation')}: ${x.ids.length}` }),
  }),
  create_page: def({
    risk: 'write',
    description: 'Create a page about a person (without parentPageId it goes inside their main page). Give the text as `markdown` (preferred) or BlockNote `content`.',
    input: z.object({ personId: z.string(), title: z.string().optional(), parentPageId: z.string().nullish(), icon: z.string().optional().describe('A Lucide icon name such as scroll-text; an emoji is turned into the nearest Lucide icon'), markdown: markdown.optional(), content: blocks.optional() }),
    refs: { personId: 'persons', parentPageId: 'pages' },
    creates: true,
    prepare: pageContent,
    apply: (a, x) => pages.createPage(a, { personId: x.personId, title: x.title, parentPageId: x.parentPageId, icon: x.icon, content: x.content }),
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('New page')} «${x.title ?? ''}»` }),
  }),
  update_page: def({
    risk: 'write',
    description: 'Change the title, icon or text of a page. New text replaces the old one entirely. Pass baseUpdatedAt from get_page to be refused if somebody changed the page meanwhile.',
    input: z.object({ id: z.string(), title: z.string().optional(), icon: z.string().optional().describe('A Lucide icon name such as scroll-text; an emoji is turned into the nearest Lucide icon'), markdown: markdown.optional(), content: blocks.optional(), baseUpdatedAt: z.number().optional(), intentional: z.boolean().optional(), separate: z.boolean().optional() }),
    refs: { id: 'pages' },
    prepare: pageContent,
    apply: (a, { id, ...patch }) => pages.updatePage(a, id, patch),
    describe: (x, c) => ({ text: `${tell('Page')}: ${pageName(x.id, c)}`, details: [x.title !== undefined && `${tell('Title_name')}: ${x.title}`, x.content && `${x.content.length} ${tell('blocks')}`].filter(Boolean) as string[] }),
  }),
  move_page: def({
    risk: 'write',
    description: 'Put a page under another page. Every page lives inside the main (first) page of the person: null means directly inside it.',
    input: z.object({ id: z.string(), parentPageId: z.string().nullable().optional(), position: z.number().optional() }),
    refs: { id: 'pages', parentPageId: 'pages' },
    apply: (a, { id, ...patch }) => pages.updatePage(a, id, patch),
    describe: (x, c) => ({ text: `${tell('Page')}: ${pageName(x.id, c)}` }),
  }),
  duplicate_page: def({
    risk: 'write',
    description: 'Copy a page with the pages inside it, next to it, as one change. Without a title the copy keeps the title.',
    input: z.object({ id: z.string(), title: z.string().max(300).optional() }),
    refs: { id: 'pages' },
    creates: true,
    apply: (a, x) => pages.duplicatePage(a, x.id, x.title),
    describe: (x, c) => ({ text: `${tell('Page')}: ${pageName(x.id, c)}`, details: [tell('Duplicate'), x.title && `${tell('Title_name')}: ${x.title}`].filter(Boolean) }),
  }),
  delete_page: def({
    risk: 'danger',
    description: 'Delete a page with its subpages. Can be undone.',
    input: z.object({ id: z.string(), ifBlank: z.boolean().optional() }),
    refs: { id: 'pages' },
    // A draft keeps the page as it was seen, so accepting it later neither sweeps up pages written
    // under it meanwhile nor deletes a page that was changed since.
    prepare: (_a, x) => (x.id.startsWith('tmp_') ? x : { ...x, ...pages.snapshot(x.id) }),
    apply: (a, x) => pages.deletePage(a, x.id, x.pageIds, x.pageUpdatedAt, x.ifBlank),
    describe: (x, c) => ({ text: `${tell('Delete')}: ${pageName(x.id, c)}` }),
  }),
  upload_photo: def({
    risk: 'write',
    description: 'Add a photo or file, by link or as base64, optionally tagged with a person.',
    input: z.object({ url: z.string().url().optional(), base64: z.string().optional(), filename: z.string().optional(), personId: z.string().nullish() }).refine((x) => !!x.url !== !!x.base64, 'give either url or base64'),
    refs: { personId: 'persons' },
    creates: true,
    prepare: async (a, x) => {
      const got = x.url ? await media.fetchRemote(x.url) : { buf: Buffer.from(x.base64, 'base64'), name: x.filename ?? 'photo' }
      return { row: await media.storeUpload(got.buf, x.filename ?? got.name, a.userId), personId: x.personId ?? null }
    },
    apply: (a, x) => media.commitUpload(a, x.row, x.personId),
    describe: (x, c) => ({ text: `${tell('Upload photo')}: ${x.row.originalName}`, details: x.personId ? [c.name(x.personId)] : [] }),
  }),
  create_story: def({
    internal: true,
    risk: 'write',
    description: "A reader's story, waiting for review.",
    input: z.object({}).passthrough(),
    creates: true,
    apply: (a, x) => stories.createStory(a, x),
    describe: (x, c) => ({
      text: `${x.about.map((id: string) => c.name(id)).join(', ')}: ${tell('Story')}${x.title ? ` «${x.title}»` : ''}`,
      details: [x.tellerId ? `${tell('As told by')}: ${c.name(x.tellerId)}` : x.tellerName && `${tell('As told by')}: ${x.tellerName}`, x.toldOn, x.audio && tell('With a voice recording'), x.body].filter(Boolean),
    }),
  }),
  update_photo: def({
    risk: 'write',
    description: 'Change the caption, date or place of a photo.',
    input: z.object({ id: z.string(), caption: z.string().optional(), date: z.string().optional(), place: z.string().optional() }),
    refs: { id: 'media' },
    apply: (a, { id, ...patch }) => media.updateMedia(a, id, patch),
    describe: (x) => ({ text: `${tell('Caption')}: ${x.caption ?? ''}`, details: [x.date, x.place].filter(Boolean) }),
  }),
  delete_photo: def({
    risk: 'danger',
    description: 'Delete a photo. Can be undone.',
    input: z.object({ id: z.string() }),
    refs: { id: 'media' },
    apply: (a, x) => media.deleteMedia(a, x.id),
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Photos_short')} ${x.id}` }),
  }),
  tag_photo: def({
    risk: 'write',
    description: 'Mark someone on a photo: personId for a person in the archive, or label alone for anyone else. Never create a person just to name them on a photo. The box is in fractions of the photo size; without a box the person is simply linked.',
    input: z.object({ mediaId: z.string(), personId: z.string().nullish(), label: z.string().max(200).nullish(), box: box.nullish() }).refine((x) => x.personId || x.label?.trim(), 'personId or label is required'),
    refs: { mediaId: 'media', personId: 'persons' },
    apply: (a, x) => media.addTag(a, x.mediaId, x, x.box ?? null),
    describe: (x, c) => ({ text: `${tell('Photos_short')}: ${x.personId ? c.name(x.personId) : x.label}` }),
  }),
  untag_photo: def({
    risk: 'danger',
    description: 'Remove a person mark from a photo. Tag ids come from list_photos.',
    input: z.object({ id: z.string() }),
    refs: { id: 'mediaTags' },
    apply: (a, x) => media.removeTag(a, x.id),
    describe: () => ({ text: `${tell('Delete')}: ${tell('Photos_short')}` }),
  }),
  set_avatar: def({
    risk: 'write',
    description: "Use a photo, or a part of it, as a person's avatar. Null mediaId removes the avatar.",
    input: z.object({ personId: z.string(), mediaId: z.string().nullable(), crop: box.nullish() }),
    refs: { personId: 'persons', mediaId: 'media' },
    prepare: (a, x) => {
      if (x.mediaId && media.getMedia(a, x.mediaId).kind !== 'image') throw new OpError(400, 'only a picture can be an avatar')
      return x
    },
    apply: (a, x) => people.setAvatar(a, x.personId, x.mediaId, x.crop),
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('Set as avatar')}` }),
  }),
  create_place: def({
    risk: 'write',
    description: 'Add a place (village, town, parish, region) with its parent, other names and map point. Check list_places first. Give lat and lon only if sure, and say in the note where they come from; without a point it stays off the map.',
    input: places.placeInput,
    creates: true,
    prepare: (_a, x) => { if (x.parentId && !isTemp(x.parentId)) places.getPlace(x.parentId); return { ...x, kind: placeKind(x.kind) } },
    apply: (a, x) => places.savePlace(a, null, x),
    describe: (x) => ({ text: `${tell('Place')}: ${x.name}`, details: placeDetails(x) }),
  }),
  update_place: def({
    risk: 'write',
    description: 'Change a place. Only the given fields change; otherNames replaces the whole list.',
    input: z.object({ id: z.string(), patch: places.placePatch }),
    prepare: (_a, x) => { if (!isTemp(x.id)) places.getPlace(x.id); return x.patch.kind === undefined ? x : { ...x, patch: { ...x.patch, kind: placeKind(x.patch.kind) } } },
    apply: (a, x) => places.savePlace(a, x.id, { ...places.getPlace(x.id), ...x.patch }),
    describe: (x) => ({ text: `${tell('Place')}: ${isTemp(x.id) ? x.patch.name ?? x.id : places.getPlace(x.id).name}`, details: placeDetails(x.patch) }),
  }),
  merge_places: def({
    risk: 'danger',
    description: 'Merge two records of one place into one: the first keeps its name, takes the other\'s names, point and note, and every card that meant the other now means it. One undo takes it back. Find candidates with list_similar_places.',
    input: z.object({ keepId: z.string(), dropId: z.string() }),
    apply: (a, x) => places.mergePlaces(a, x.keepId, x.dropId),
    describe: (x) => ({ text: `${tell('Merge places')}: ${places.getPlace(x.dropId).name} → ${places.getPlace(x.keepId).name}` }),
  }),
  add_version: def({
    risk: 'write',
    description: 'Record a value found in a source for a person (a birth or death date or place, a name). Keeps what was there: the first value of an empty field becomes the main one, otherwise a person chooses. Prefer it to update_person. Give `source`, or reuse one with `sourceId` from get_person. Returns claimId.',
    input: z.object({
      personId: z.string(),
      field: claimField,
      value: z.string().min(1).max(120),
      sourceId: z.string().max(40).optional(),
      source: sourceInput.optional().describe('A new source for this person'),
    }),
    refs: { personId: 'persons' },
    // A death for a living person would show their card to readers, so an agent is refused before anything is queued.
    prepare: (a, x) => { if (x.field === 'deathDate' || x.field === 'deathPlace') assertAgentKeepsVisibility(a, personFor(a, x.personId), { [x.field]: x.value }); return x },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      const source = x.source ? { ...x.source, id: newId(), ref: x.source.ref ?? '', page: x.source.page ?? '', url: x.source.url ?? '' } : null
      const sources = source ? [...p.sources, source] : p.sources
      if (x.sourceId && !sources.some((s) => s.id === x.sourceId)) throw new OpError(404, `source ${x.sourceId} not found on this person`)
      const patch = claims.addVersion({ ...p, sources }, x.field, x.value, source?.id ?? x.sourceId ?? null)
      // The version just recorded is the newest one with this field and value (the card's own current value may also appear as a version).
      const claimId = (patch.claims as { id: string; field: string; value: string }[] | undefined)?.findLast((c) => c.field === x.field && c.value === x.value)?.id
      // The id of the version just recorded, to choose or reject it later.
      return { ...people.updatePerson(a, x.personId, { sources, ...patch }), ...(claimId ? { claimId } : {}) }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} = ${x.value}`, details: [x.source?.title].filter(Boolean) }),
  }),
  add_source: def({
    risk: 'write',
    description: 'Add a source to a person: an archive, a book or who told it. The answer has its sourceId, for add_version.',
    input: z.object({ personId: z.string() }).extend(sourceInput.shape),
    refs: { personId: 'persons' },
    prepare: (_a, x) => {
      if (x.repositoryId && !isTemp(x.repositoryId) && !getDb().select({ id: schema.repositories.id }).from(schema.repositories).where(eq(schema.repositories.id, x.repositoryId)).get()) throw new OpError(404, `archive ${x.repositoryId} not found (list_archives)`)
      return x
    },
    apply: (a, { personId, ...s }) => {
      const p = personFor(a, personId)
      const source = { ...s, id: newId(), ref: s.ref ?? '', page: s.page ?? '', url: s.url ?? '' }
      people.updatePerson(a, personId, { sources: [...p.sources, source] })
      return { sourceId: source.id }
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.title}`, details: [x.ref, x.page].filter(Boolean) }),
  }),
  remove_source: def({
    risk: 'danger',
    description: 'Remove a source from a person. Source ids come from get_person. Refused while a version of a value relies on it.',
    input: z.object({ personId: z.string(), sourceId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      if (!p.sources.some((s) => s.id === x.sourceId)) throw new OpError(404, `source ${x.sourceId} not found on this person`)
      const user = p.claims.find((c) => c.sourceId === x.sourceId)
      if (user) throw new OpError(409, `the version ${user.value} of ${user.field} relies on this source`)
      people.updatePerson(a, x.personId, { sources: p.sources.filter((s) => s.id !== x.sourceId) })
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${tell('Delete')} ${x.sourceId}` }),
  }),
  restore_version: def({
    risk: 'write',
    description: 'Bring back a version marked as wrong. Version ids come from get_person (`claims`).',
    input: z.object({ personId: z.string(), field: claimField, versionId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      assertVersion(p, x.field, x.versionId)
      return people.updatePerson(a, x.personId, claims.restore(p, x.field, x.versionId))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} ← ${x.versionId}` }),
  }),
  choose_version: def({
    risk: 'write',
    description: 'Make one version of a value the main one. Version ids come from get_person (`claims`). A value not yet saved as a version has the id cur:<field>:<value>.',
    input: z.object({ personId: z.string(), field: claimField, versionId: z.string() }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      assertVersion(p, x.field, x.versionId)
      const rejected = claims.versions(p, x.field).find((c) => c.id === x.versionId)?.status === 'rejected'
      if (rejected) throw new OpError(409, tell('A rejected version cannot be chosen. Restore it first.'))
      return people.updatePerson(a, x.personId, claims.accept(p, x.field, x.versionId))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} → ${x.versionId}` }),
  }),
  reject_version: def({
    risk: 'danger',
    description: 'Mark a version as wrong, with the reason. It is kept, so nobody accepts it again. If it was the main one, the next version takes over.',
    input: z.object({ personId: z.string(), field: claimField, versionId: z.string(), reason: z.string().min(1).max(200) }),
    refs: { personId: 'persons' },
    apply: (a, x) => {
      const p = personFor(a, x.personId)
      assertVersion(p, x.field, x.versionId)
      return people.updatePerson(a, x.personId, claims.reject(p, x.field, x.versionId, x.reason))
    },
    describe: (x, c) => ({ text: `${c.name(x.personId)}: ${x.field} ✕ ${x.reason}` }),
  }),
  import_text: def({
    risk: 'danger',
    description: `Add several people at once: one confirmation, one undo; only adds and changes. Always reviewed for tokens. One person per line: Name Surname b: 1880, bp: Tula, d: 1950, dp: Oryol, sex: m, maiden: Ivanova. "A + B m: 1905" is a couple; indented lines under it are their children (never a spouse). A name repeated is the same person; id: X points at someone already in the archive. Example:
Иван Соколов id: abc + Анна Соколова
  Глеб Соколов b: 1950, sex: m
The answer lists each new person's id.`,
    input: z.object({ text: z.string().min(1), resolutions: z.record(z.string(), z.string()).optional().describe('For ambiguous names reported in an error: reference → person id, or "new"') }),
    bulk: true,
    expand: (a, x) => {
      const plan = planFamilyText(parseFamilyText(x.text), people.getGraph(a), x.resolutions)
      if (plan.errors.length || plan.ambiguous.length) throw new OpError(422, JSON.stringify({ errors: plan.errors, ambiguous: plan.ambiguous }))
      if (isAgent(a)) assertPlanSound(a, plan.ops)
      return plan.ops
    },
    apply: () => { throw new OpError(500, 'import_text is expanded before applying') },
    describe: () => ({ text: '' }),
  }),
  import_gedcom: def({
    risk: 'danger',
    description: 'Import a GEDCOM 5.5.1 or 7.0 file as text. Always goes to review for tokens.',
    input: z.object({ text: z.string().min(1), mode: z.enum(['add', 'merge', 'replace']).default('add') }),
    bulk: true,
    apply: (a, x) => importGedcom(a, x.text, x.mode),
    describe: (x) => {
      const n = (x.text.match(/^0 @[^@]+@ INDI/gm) ?? []).length
      // A replace deletes the tree: whoever accepts it must read that, not just a count of people.
      if (x.mode === 'replace') {
        const removed = getDb().select({ id: schema.persons.id }).from(schema.persons).all().length
        return { text: `${tell('Replace the tree with a file')}: ${n} ${tell('people_count')} · ${tell('Deleted')}: ${removed}` }
      }
      const verb = x.mode === 'merge' ? 'Объединить с файлом' : 'Импорт GEDCOM'
      // Whoever accepts the draft reads who is in it, not only how many.
      const names = [...x.text.matchAll(/^1 NAME (.*)$/gm)].slice(0, 30).map((m) => m[1].replace(/\//g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
      return { text: `${tell(verb)}: ${n} ${tell('people_count')}`, details: names.length < n ? [...names, '…'] : names }
    },
  }),
  import_kinship_case: def({
    risk: 'danger',
    description: 'Bring in a research case from the ex-USSR kinship skill: its case_id and the text of its four CSV registers. Candidates stay separate cards, hypotheses stay notes, never chart lines; everyone not known dead counts as living. Importing again adds only what is new. Always reviewed for tokens.',
    input: caseFiles,
    bulk: true,
    apply: (a, x) => importCase(a, x),
    describe: () => ({ text: tell('Case import') }),
  }),
  undo: def({
    risk: 'danger',
    description: 'Roll back a change from the history. A token can undo only its own changes.',
    input: z.object({ historyId: z.string() }),
    direct: true,
    apply: (a, x) => {
      const was = getDb().select({ summary: schema.history.summary }).from(schema.history).where(eq(schema.history.id, x.historyId)).get()?.summary
      undo(a, x.historyId, say('Undone'))
      // Said back, so a model (or a person) knows what is gone.
      return { ok: true, ...(was ? { undone: was } : {}) }
    },
    describe: () => ({ text: tell('Undone') }),
  }),
  rollback_to: def({
    risk: 'danger',
    description: 'Roll back the chosen change and every change after it, newest first.',
    input: z.object({ historyId: z.string() }),
    direct: true,
    ownerOnly: true,
    apply: (a, x) => rollbackTo(a, x.historyId, say('Undone')),
    describe: () => ({ text: tell('Undone') }),
  }),
  undo_person: def({
    risk: 'danger',
    description: 'Roll back one person\'s part of a change, such as one card of an import.',
    input: z.object({ historyId: z.string(), personId: z.string() }),
    direct: true,
    apply: (a, x) => undoPart(a, x.historyId, x.personId, say('Undone')),
    describe: () => ({ text: tell('Undone') }),
  }),
  ...CHART_OPS,
}
