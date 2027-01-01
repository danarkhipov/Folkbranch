// The archive's own genogram marker kinds, and catalogue kinds hidden from the picker. Like places and archives: anyone
// who reads the archive reads them (minus sensitive ones, for readers), only editors change them, and every change is
// in the history and can be undone. Markers on cards are a list on the person (lib/ops/people.ts, `markers`).
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { catalogueMarker, editorsOnlyCategory, IDENTITY_SETTING, MARKER_COLORS, OWN_CATEGORY, OWN_COLOR, OWN_PREFIX, type MarkerKindRow, sensitiveCategory, sensitiveOwnKind } from '../genogram'
import { knownIcon } from '../icon-search'
import { checkMarkerImage, MARKER_IMAGE_URL_MAX } from '../marker-image'
import type { Marker } from '../types'
import type { ImportedMarker } from '../gedcom'
import { type Actor, type Changes, mutate, newId, OpError, requireAccess, seesOnlyPublic } from './core'
import { say, setSetting } from './app-config'
import { getGraph } from './people'
import { cardsWith, checkMarkers, identityMarkersOn, knownKinds, markerKindRows } from './marker-check'

// Checking a card's markers lives apart, so lib/ops/people.ts can use it without importing this file (which reads the graph).
export { cardsWith, checkMarkers, identityMarkersOn, knownKinds }

// An uploaded icon: the type it claims is the type its bytes are, at most 64 KB, and an SVG with nothing that acts.
const imageInput = z.string().max(MARKER_IMAGE_URL_MAX, 'the icon file is larger than 64 KB').superRefine((url, ctx) => {
  const r = checkMarkerImage(url)
  if (!r.ok) ctx.addIssue({ code: 'custom', message: r.reason === 'size' ? 'the icon file is larger than 64 KB' : r.reason === 'type' ? 'an icon must be a PNG, SVG or WebP file' : 'the icon file is not a usable PNG, SVG or WebP image' })
})
const kindFields = {
  label: z.string().trim().min(1).max(40),
  description: z.string().trim().max(140),
  category: z.string().trim().max(40),
  color: z.enum(MARKER_COLORS),
  // Any Lucide icon, by its name or an older one.
  icon: z.string().trim().max(60).refine(knownIcon, 'unknown icon: use a Lucide icon name'),
  // An uploaded icon, drawn instead of `icon`; null takes it away.
  image: imageInput.nullable(),
  sensitive: z.boolean(),
  hidden: z.boolean(),
}
// A kind of the archive's own is sensitive unless the editor says otherwise: nobody knows yet what it will be used for.
export const kindInput = z.object({
  ...kindFields,
  description: kindFields.description.default(''),
  category: kindFields.category.default(OWN_CATEGORY),
  color: kindFields.color.default(OWN_COLOR),
  icon: kindFields.icon.default('tag'),
  image: kindFields.image.default(null),
  sensitive: kindFields.sensitive.default(true),
  hidden: kindFields.hidden.default(false),
})
// A change names only what changes: a field left out keeps its value (defaults would put it back to new).
export const kindPatch = z.object(kindFields).partial()

/** One marker on a card, as people and agents send it. */
export const markerInput = z.object({
  id: z.string().min(1).max(40),
  kind: z.string().min(1).max(80),
  note: z.string().max(800).optional(),
  from: z.string().max(60).optional(),
  to: z.string().max(60).optional(),
  source: z.string().max(300).optional(),
  certainty: z.enum(['documented', 'family', 'assumed']).optional(),
  visibility: z.enum(['readers', 'editors']).optional(),
})

const rows = markerKindRows
const toRow = (r: typeof schema.markerKinds.$inferSelect): MarkerKindRow => ({ id: r.id, builtin: r.builtin, label: r.label, description: r.description, category: r.category, color: r.color, icon: r.icon, image: r.image ?? null, sensitive: r.sensitive, hidden: r.hidden, position: r.position })

/** Every row, for the server's own use: naming a kind in a review or the history. */
export const ownMarkerKinds = () => rows().map(toRow)

/**
 * The archive's own kinds and the catalogue kinds it hides. A reader is told about a sensitive kind only when an editor
 * opened one of its markers to readers on a card the reader is sent: then it comes with that marker, so the card can
 * name it. No other sensitive kind is named.
 */
export function listMarkerKinds(actor: Actor): MarkerKindRow[] {
  const all = rows().map(toRow)
  if (!seesOnlyPublic(actor)) return all
  const shown = new Set(getGraph(actor).persons.flatMap((p) => (p.markers ?? []).map((m) => m.kind)))
  return all.filter((r) => !sensitiveOwnKind(r) || shown.has(r.id))
}

export function setIdentityMarkers(actor: Actor, on: boolean) {
  requireAccess(actor, 'visibility.edit')
  setSetting(IDENTITY_SETTING, on ? '1' : '0')
  return { on }
}

export function saveMarkerKind(actor: Actor, id: string | null, raw: unknown) {
  requireAccess(actor, 'genogram.edit')
  const db = getDb()
  if (!id) {
    const v = kindInput.parse(raw)
    const position = Math.max(-1, ...rows().filter((r) => !r.builtin).map((r) => r.position)) + 1
    const created = `${OWN_PREFIX}${newId()}`
    return mutate(actor, { summary: `${say('Genogram marker')}: ${v.label}` }, (c) => {
      c.insert('markerKinds', { id: created, builtin: false, ...v, sensitive: sensitiveOwnKind(v), position, updatedAt: Date.now() })
      return { id: created }
    })
  }
  // A catalogue kind can only be hidden or shown again: its words belong to the app.
  if (catalogueMarker(id)) {
    const { hidden } = z.object({ hidden: z.boolean() }).parse(raw)
    const was = db.select().from(schema.markerKinds).where(eq(schema.markerKinds.id, id)).get()
    return mutate(actor, { summary: `${say('Genogram marker')}: ${say(catalogueMarker(id)!.label)}` }, (c) => {
      if (was) c.update('markerKinds', id, { hidden, updatedAt: Date.now() })
      else c.insert('markerKinds', { id, builtin: true, hidden, updatedAt: Date.now() })
      return { id }
    })
  }
  const was = db.select().from(schema.markerKinds).where(eq(schema.markerKinds.id, id)).get()
  if (!was || was.builtin) throw new OpError(404, 'not found')
  const v = kindPatch.parse(raw)
  return mutate(actor, { summary: `${say('Genogram marker')}: ${v.label ?? was.label}` }, (c) => {
    c.update('markerKinds', id, { ...v, ...(sensitiveCategory(v.category ?? was.category) ? { sensitive: true } : {}), updatedAt: Date.now() })
    return { id }
  })
}

/** Puts the archive's own kinds in this order. Ids left out keep their place after the listed ones. */
export function orderMarkerKinds(actor: Actor, ids: string[]) {
  requireAccess(actor, 'genogram.edit')
  const own = rows().filter((r) => !r.builtin).sort((a, b) => a.position - b.position)
  const known = new Set(own.map((r) => r.id))
  const wanted = ids.filter((id, i) => known.has(id) && ids.indexOf(id) === i)
  const order = [...wanted, ...own.map((r) => r.id).filter((id) => !wanted.includes(id))]
  mutate(actor, { summary: say('Order of genogram markers'), silentWhenUnchanged: true }, (c) => {
    order.forEach((id, position) => { if (own.find((r) => r.id === id)!.position !== position) c.update('markerKinds', id, { position }) })
  })
}

/** How many cards carry a kind: said before deleting it. */
export function markerUses(actor: Actor, id: string) {
  requireAccess(actor, 'genogram.edit')
  return { cards: cardsWith(id).length }
}

/**
 * Deletes one of the archive's own kinds. The cards that carry it lose that marker in the same change, so nothing points
 * at a kind that is gone, and one undo brings the kind and every card's marker back.
 */
export function deleteMarkerKind(actor: Actor, id: string) {
  requireAccess(actor, 'genogram.delete')
  const db = getDb()
  const was = db.select().from(schema.markerKinds).where(eq(schema.markerKinds.id, id)).get()
  if (!was || was.builtin) throw new OpError(404, 'not found')
  const cards = cardsWith(id)
  // The summary is what readers of those cards see in the history: a sensitive kind's name stays out of it.
  const named = was.sensitive || editorsOnlyCategory(was.category) ? say('Genogram marker') : `${say('Genogram marker')} ${was.label}`
  mutate(actor, { summary: `${say('Delete')}: ${named}`, personIds: cards.map((p) => p.id) }, (c) => {
    for (const p of cards) c.update('persons', p.id, { markers: JSON.stringify((JSON.parse(p.markers) as Marker[]).filter((m) => m.kind !== id)), updatedAt: Date.now() })
    c.remove('markerKinds', id)
  })
  return { cards: cards.length }
}

/**
 * Turns markers read from a file into this archive's, inside the import's change: a catalogue id or one of the archive's
 * own ids is kept; a kind it does not know is matched by its label, or becomes a kind of its own (sensitive, as any new
 * one), so nothing a file says is dropped. One resolver per import, so a label met twice makes one kind.
 */
export function markerImporter(c: Changes) {
  const own = rows().filter((r) => !r.builtin)
  const ids = new Set(own.map((r) => r.id))
  const byLabel = new Map(own.map((r) => [r.label.trim().toLowerCase(), r.id]))
  let position = Math.max(-1, ...own.map((r) => r.position))
  const kindOf = (m: ImportedMarker) => {
    if (catalogueMarker(m.kind) || ids.has(m.kind)) return m.kind
    const label = (m.label || m.kind).trim().slice(0, 40)
    const key = label.toLowerCase()
    const found = byLabel.get(key)
    if (found) return found
    const id = `${OWN_PREFIX}${newId()}`
    c.insert('markerKinds', { id, builtin: false, label, description: '', category: OWN_CATEGORY, color: OWN_COLOR, icon: 'tag', sensitive: true, hidden: false, position: ++position, updatedAt: Date.now() })
    byLabel.set(key, id)
    return id
  }
  // What the file says beside the kind, without the empty fields.
  const extras = (m: ImportedMarker) => Object.fromEntries((['note', 'from', 'to', 'source', 'certainty', 'visibility'] as const).map((k) => [k, m[k]]).filter(([, v]) => v))
  // A file cannot open a sensitive kind to readers: that choice is made on the card, by a person, one marker at a time.
  const sensitive = (kind: string) => { const c = catalogueMarker(kind); if (c) return !!c.sensitive; const r = own.find((x) => x.id === kind); return r ? r.sensitive || editorsOnlyCategory(r.category) : true }
  return (list: ImportedMarker[]): Marker[] => list.map((m) => {
    const kind = kindOf(m), more = extras(m)
    if (more.visibility === 'readers' && sensitive(kind)) delete more.visibility
    return { id: newId(), kind, ...more }
  })
}
