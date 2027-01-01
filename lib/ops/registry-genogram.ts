// Writes on genogram markers, marker kinds and relationship lines. Split from registry.ts; the same rules apply.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'

import { newId, OpError, type Actor } from './core'

import * as people from './people'

import { cardsWith, checkMarkers, deleteMarkerKind, kindPatch, ownMarkerKinds, saveMarkerKind } from './genogram'
import { checkMarkerImage, MARKER_IMAGE_TYPES, MARKER_IMAGE_URL_MAX } from '../marker-image'
import { catalogueMarker, MARKER_CATEGORIES, MARKER_COLORS, OWN_CATEGORY } from '../genogram'
import type { Marker } from '../types'
import { normaliseTie, tieDef, tieYears } from '../genogram-ties'
import * as ties from './ties'

import { sayRange, tell } from './settings'
import { certainty, type Def, def, personFor, isTemp, nameOfReal } from './op-defs'
import { taken } from './takes-away'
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

/** The marker on a person, or a 404 an agent can read. */
const markerOn = (a: Actor, personId: string, markerId: string) => {
  const p = personFor(a, personId)
  const list = (p.markers ?? []) as Marker[]
  const m = list.find((x) => x.id === markerId)
  if (!m) throw new OpError(404, `marker ${markerId} not found on this person`)
  return { list, m }
}
/** A relationship kind in the archive's words, as markerName. */
const tieName = (kind: string) => {
  const def = tieDef(kind)
  if (def) return tell(def.label)
  return ties.tieKindRows().find((k) => k.id === kind)?.label || kind
}

/** "A → B: Conflict, 1960–1975": who, which way, what, when. */
const tieText = (t: { aId: string; bId: string; kind: string; direction?: string; from?: string; to?: string }, name: (id: string) => string) => {
  const n = normaliseTie({ aId: t.aId, bId: t.bId, kind: t.kind, direction: t.direction as 'forward' | 'mutual' | 'backward' | undefined })
  return `${name(n.aId)} ${n.direction === 'forward' ? '→' : '↔\uFE0E'} ${name(n.bId)}: ${[tieName(t.kind), tieYears(t)].filter(Boolean).join(', ')}`
}

const tieRowOr404 = (id: string) => {
  const row = getDb().select().from(schema.ties).where(eq(schema.ties.id, id)).get()
  if (!row) throw new OpError(404, `relationship ${id} not found`)
  return ties.tieOfRow(row)
}

export const GENOGRAM_OPS: Record<string, Def> = {
  add_marker: def({
    access: 'genogram.edit',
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
    access: 'genogram.edit',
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
    access: 'genogram.edit',
    description: "Add a marker kind of the archive's own, for add_marker; image may give it an uploaded picture. Readers do not see it until a person opens it in Settings.",
    input: z.strictObject(kindWords),
    creates: true,
    prepare: (_a, x) => { const v = withPicture(x); checkKindWords(v); return v },
    // Sensitive whoever asks: nobody knows yet what a new kind will be used for (see kindInput).
    apply: (a, x) => saveMarkerKind(a, null, { ...x, sensitive: true }),
    describe: (x) => ({ text: `${tell('Genogram marker')}: ${x.label}`, details: [categoryName(x.category), x.description, pictureText(x), tell('Hidden from readers')].filter(Boolean) }),
  }),
  update_marker_kind: def({
    access: 'genogram.edit',
    description: 'Change the words, category, icon, uploaded picture (image) or colour of an own marker kind. hidden true takes any kind out of the picker (markers on cards stay), false offers it again.',
    // Who sees a kind's markers (sensitive) is left out: only a person opens a kind to readers, in Settings.
    input: z.strictObject({ id: z.string(), ...kindWords, label: kindWords.label.optional(), hidden: z.boolean().optional() }),
    prepare: (_a, x) => {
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
    access: 'genogram.delete',
    description: 'Delete an own marker kind. Every card loses that marker in the same change; one undo brings all back. Hide a catalogue kind with update_marker_kind.',
    input: z.object({ id: z.string() }),
    prepare: (_a, x) => { ownKindOr404(x.id); return x },
    apply: (a, x) => deleteMarkerKind(a, x.id),
    // Whoever allows it reads how many cards lose the marker, not only the kind's name.
    describe: (x) => ({ text: `${tell('Delete')}: ${tell('Genogram marker')} «${markerName(x.id)}»`, details: [`${tell('Cards that lose this marker')}: ${cardsWith(x.id).length}`] }),
  }),
  remove_marker: def({
    access: 'genogram.delete',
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
    access: 'genogram.edit',
    description: 'Add a relationship line between two people (close, cut off, conflict, care). Kinds: list_tie_kinds. direction, seen from aId: forward, backward or mutual.',
    input: ties.tieInput,
    // Who may see a line is an editor's choice on the card, as it is for markers: an agent cannot open one to readers.
    agentInput: ties.tieInput.omit({ visibility: true }).strict(),
    refs: { aId: 'persons', bId: 'persons' },
    prepare: (_a, x: ties.TieInput) => { ties.checkTie(normaliseTie(x)); return x },
    apply: (a, x) => ties.addTie(a, x),
    describe: (x, c) => ({ text: tieText(x, c.name), details: [x.note, x.source].filter(Boolean) }),
  }),
  update_tie: def({
    access: 'genogram.edit',
    description: 'Change a relationship line; only the given fields change, "" clears certainty. Ids from get_person.',
    input: ties.tiePatch.extend({ id: z.string() }),
    agentInput: ties.tiePatch.omit({ visibility: true }).extend({ id: z.string() }).strict(),
    prepare: (_a, x: z.infer<typeof ties.tiePatch> & { id: string }) => {
      const { id, ...patch } = x
      if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
      const was = tieRowOr404(id)
      ties.checkTie(normaliseTie({ ...was, ...patch, direction: patch.direction ?? was.direction }))
      return x
    },
    // Drawn between other people, the line these two had is gone.
    takes: (_a, x) => {
      const was = tieRowOr404(x.id), ends = [x.aId ?? was.aId, x.bId ?? was.bId]
      return taken('genogram.delete', [was.aId, was.bId].every((id) => ends.includes(id)) ? [] : [tieText(was, nameOfReal)])
    },
    apply: (a, { id, ...patch }) => ties.updateTie(a, id, patch),
    describe: (x) => {
      const row = getDb().select().from(schema.ties).where(eq(schema.ties.id, x.id)).get()
      const was = row ? ties.tieOfRow(row) : null
      return { text: was ? tieText({ ...was, ...x, direction: x.direction ?? was.direction }, nameOfReal) : x.id, details: [x.note, x.source].filter(Boolean) }
    },
  }),
  remove_tie: def({
    access: 'genogram.delete',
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
    access: 'genogram.edit',
    description: 'Hide a relationship kind from the add_tie list (hidden true) or offer it again. Drawn lines keep their kind.',
    input: z.object({ id: z.string(), hidden: z.boolean() }),
    prepare: (_a, x) => { if (!tieDef(x.id)) throw new OpError(404, `relationship kind ${x.id} not found (list_tie_kinds)`); return x },
    apply: (a, x) => ties.setTieKindHidden(a, x.id, x.hidden),
    describe: (x) => ({ text: `${tell('Relationship_tie')}: ${tieName(x.id)}`, details: [(x.hidden ? tell('Leaves the list when adding') : tell('Back in the list when adding'))] }),
  }),
}
