// Relationship lines between two people (lib/genogram-ties.ts): close, cut off, in conflict. One row each, so any two
// people may have several over the years, and each change is in the history and can be undone. Readers see them through
// the graph (lib/ops/people.ts), which leaves out the sensitive ones and any that touch a person they cannot see.
import { eq, inArray, or } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { ISO_STYLE } from '../dates-format'
import { TIE_HIDE_PREFIX, tieDef, tieKinds, tieRules, tieShownToReaders, tieYears, uniteTies, normaliseTie, type TieKind, type TieKindRow, type TieRules } from '../genogram-ties'
import { personName, type Certainty, type Graph, type MarkerVisibility, type Tie } from '../types'
import type { ImportedTie } from '../gedcom'
import { type Actor, type Changes, mutate, newId, OpError, requireAccess, seesOnlyPublic } from './core'
import { say } from './app-config'
import { assertRange } from './date-range'

const CERTAINTY = ['documented', 'family', 'assumed'] as const
const VISIBILITY = ['readers', 'editors'] as const
const certainty = z.enum(CERTAINTY)
const visibility = z.enum(VISIBILITY)
// An empty choice in the same list rather than an either-or: shorter for an agent to read.
const certaintyOrNone = z.enum([...CERTAINTY, ''])
const visibilityOrNone = z.enum([...VISIBILITY, ''])
const tieFields = {
  aId: z.string().min(1).max(40),
  bId: z.string().min(1).max(40),
  kind: z.string().min(1).max(80),
  // Seen from A: towards B, from B, or both ways. B towards A is stored with the two people swapped.
  direction: z.enum(['forward', 'mutual', 'backward']),
  note: z.string().max(800),
  from: z.string().max(60),
  to: z.string().max(60),
  source: z.string().max(300),
  certainty,
  visibility,
}

/** One tie as people and agents send it. An empty certainty or visibility is no choice made. */
export const tieInput = z.object({
  ...tieFields,
  direction: tieFields.direction.optional(),
  note: tieFields.note.optional(),
  from: tieFields.from.optional(),
  to: tieFields.to.optional(),
  source: tieFields.source.optional(),
  certainty: certaintyOrNone.optional(),
  visibility: visibilityOrNone.optional(),
})
/** A change names only what changes; an empty certainty or visibility takes the choice away. */
export const tiePatch = z.object({
  ...tieFields,
  certainty: certaintyOrNone,
  visibility: visibilityOrNone,
}).partial()

export type TieInput = z.infer<typeof tieInput>
type TieRow = typeof schema.ties.$inferSelect

/** A stored row as the graph carries it: empty fields left out. */
export function tieOfRow(r: TieRow): Tie {
  return {
    id: r.id, aId: r.aId, bId: r.bId, kind: r.kind, direction: r.direction === 'forward' ? 'forward' : 'mutual',
    ...(r.note ? { note: r.note } : {}), ...(r.dateFrom ? { from: r.dateFrom } : {}), ...(r.dateTo ? { to: r.dateTo } : {}),
    ...(r.source ? { source: r.source } : {}), ...(r.certainty ? { certainty: r.certainty as Certainty } : {}),
    ...(r.visibility ? { visibility: r.visibility as MarkerVisibility } : {}),
  }
}

/** A tie as a row's columns, for insert or update. */
const columnsOf = (t: Omit<Tie, 'id'>) => ({
  aId: t.aId, bId: t.bId, kind: t.kind, direction: t.direction, note: t.note?.trim() ?? '', dateFrom: t.from?.trim() ?? '', dateTo: t.to?.trim() ?? '',
  source: t.source?.trim() ?? '', certainty: t.certainty ?? '', visibility: t.visibility ?? '',
})

/** Every tie as stored, for the graph. */
export const allTies = () => getDb().select().from(schema.ties).all().map(tieOfRow)

/** The rows of `marker_kinds` about relationships: the catalogue kinds the archive hides, and later its own kinds. */
export function tieKindRows(): TieKindRow[] {
  return getDb().select().from(schema.markerKinds).where(eq(schema.markerKinds.scope, 'tie')).all().map((r) => ({
    id: r.id, builtin: r.builtin, hidden: r.hidden, sensitive: r.sensitive, label: r.label, description: r.description, category: r.category, color: r.color, position: r.position,
  }))
}

export const currentTieRules = (): TieRules => tieRules(tieKindRows())

/**
 * Whether a model may be given this line: the same rule as for sensitive markers (agentMarkerFilter). Opening one to relatives
 * is not consent to send it to a model, so a sensitive kind never goes, whoever it is shown to. `living` answers for the
 * people at its ends; someone unknown counts as living.
 */
export function agentTieFilter(living: (personId: string) => boolean | undefined) {
  const rules = currentTieRules()
  return (t: Pick<Tie, 'aId' | 'bId' | 'kind' | 'visibility'>) => rules.known(t.kind) && !rules.sensitive.has(t.kind) && t.visibility !== 'editors'
    && !(rules.whileLiving.has(t.kind) && ((living(t.aId) ?? true) || (living(t.bId) ?? true)))
}

/**
 * Whether a change to a relationship line may be told to someone given this graph: only of a line that is in it, and each side of
 * the change by who may see the line now. History keeps only the fields that moved, so the rest is read from the line. One hidden
 * or removed since keeps its kind and years to editors, whatever was so then. `allowed` is the rule the graph's own lines went by.
 */
export function tieChangeShown(g: Graph, allowed: (t: Tie) => boolean) {
  const now = new Map((g.ties ?? []).map((t) => [t.id, t]))
  return (c: { table: string; id: string; before: object | null; after: object | null }) => {
    const line = now.get(c.id)
    return c.table !== 'ties' || (!!line && [c.before, c.after].every((side) => !side || allowed({ ...line, ...side, visibility: line.visibility })))
  }
}
export function tieChangeForReaders(g: Graph) {
  const byId = new Map(g.persons.map((p) => [p.id, p])), rules = currentTieRules()
  return tieChangeShown(g, (t) => tieShownToReaders(t, new Set(), byId, rules))
}

/** The kinds a picker offers, with the ones the archive hides marked. A reader is not told about sensitive kinds at all. */
export function listTieKinds(actor: Actor): TieKind[] {
  const all = tieKinds(tieKindRows())
  return seesOnlyPublic(actor) ? all.filter((k) => !k.sensitive) : all
}

/** Hides a catalogue kind from the picker, or offers it again. Ties that have it keep it. */
export function setTieKindHidden(actor: Actor, id: string, hidden: boolean) {
  requireAccess(actor, 'genogram.edit')
  const def = tieDef(id)
  if (!def) throw new OpError(404, 'not found')
  const rowId = `${TIE_HIDE_PREFIX}${id}`
  const was = getDb().select().from(schema.markerKinds).where(eq(schema.markerKinds.id, rowId)).get()
  return mutate(actor, { summary: `${say('Relationship_tie')}: ${say(def.label)}`, silentWhenUnchanged: true }, (c) => {
    if (was) c.update('markerKinds', rowId, { hidden, updatedAt: Date.now() })
    else c.insert('markerKinds', { id: rowId, builtin: true, hidden, scope: 'tie', updatedAt: Date.now() })
    return { id, hidden }
  })
}

const directionRule = (kind: string) => tieKinds(tieKindRows()).find((k) => k.id === kind)?.direction

/** Names and whether each is alive, for the ends of ties. */
function peopleRows(ids: string[]) {
  const rows = ids.length ? getDb().select({ id: schema.persons.id, givenName: schema.persons.givenName, surname: schema.persons.surname, living: schema.persons.living }).from(schema.persons).where(inArray(schema.persons.id, ids)).all() : []
  return new Map(rows.map((r) => [r.id, r]))
}

/**
 * A tie before it is written: a kind that exists, two different people who both exist, and for `other` a note that says
 * what it was. Ids of people a draft has yet to create (`tmp_`) are checked when the draft is applied.
 */
export function checkTie(t: Pick<Tie, 'aId' | 'bId' | 'kind' | 'note'>, rules: TieRules = currentTieRules()) {
  if (!rules.known(t.kind)) throw new OpError(400, `unknown relationship kind: ${t.kind} (ids are in list_tie_kinds)`)
  if (t.aId === t.bId) throw new OpError(400, 'a relationship needs two different people')
  if (t.kind === 'other' && !t.note?.trim()) throw new OpError(400, 'say in the note what the relationship was')
  const real = [t.aId, t.bId].filter((id) => !id.startsWith('tmp_'))
  const found = peopleRows(real)
  const missing = real.find((id) => !found.has(id))
  if (missing) throw new OpError(404, `person ${missing} not found`)
}

/**
 * The line in the history. Readers of either card see it, so a kind they would not be shown (sensitive, kept for editors,
 * or sensitive while one of them lives) is not named, nor are its years.
 */
function summaryOf(t: Omit<Tie, 'id'>, rules: TieRules) {
  const people = peopleRows([t.aId, t.bId])
  const name = (id: string) => { const p = people.get(id); return (p && personName(p)) || say('Untitled') }
  const shown = tieShownToReaders(t, new Set(), people, rules)
  const kind = tieKinds(tieKindRows()).find((k) => k.id === t.kind)
  // Stored for later reading: the years are in ISO, and the history shows them in each reader's format.
  const years = tieYears(t, ISO_STYLE)
  const what = shown && kind ? ` · ${kind.builtin ? say(kind.label) : kind.label}${years ? ` ${years}` : ''}` : ''
  return `${say('Relationship_tie')}: ${name(t.aId)} ${shown && t.direction === 'forward' ? '→' : '—'} ${name(t.bId)}${what}`
}

const getRow = (id: string) => getDb().select().from(schema.ties).where(eq(schema.ties.id, id)).get()

export function addTie(actor: Actor, raw: unknown): Tie {
  requireAccess(actor, 'genogram.edit')
  const { certainty: cert, visibility: vis, ...v } = tieInput.parse(raw)
  const t = normaliseTie({ ...v, ...(cert ? { certainty: cert } : {}), ...(vis ? { visibility: vis } : {}) }, directionRule(v.kind))
  const rules = currentTieRules()
  checkTie(t, rules)
  assertRange(t.from, t.to)
  const id = newId(), now = Date.now()
  return mutate(actor, { summary: summaryOf(t, rules), personIds: [t.aId, t.bId] }, (c) => tieOfRow(c.insert('ties', { id, ...columnsOf(t), createdAt: now, updatedAt: now })))
}

export function updateTie(actor: Actor, id: string, raw: unknown): Tie {
  requireAccess(actor, 'genogram.edit')
  const row = getRow(id)
  if (!row) throw new OpError(404, `relationship ${id} not found`)
  const patch = tiePatch.parse(raw)
  const was = tieOfRow(row)
  const { certainty: cert, visibility: vis, ...rest } = patch
  const merged = { ...was, ...rest, direction: rest.direction ?? was.direction }
  if (cert !== undefined) { if (cert) merged.certainty = cert; else delete merged.certainty }
  if (vis !== undefined) { if (vis) merged.visibility = vis; else delete merged.visibility }
  const { aId, bId, kind, direction, note, from, to, source, certainty: c, visibility: v } = normaliseTie(merged, directionRule(merged.kind))
  const t: Omit<Tie, 'id'> = { aId, bId, kind, direction, note, from, to, source, ...(c ? { certainty: c } : {}), ...(v ? { visibility: v } : {}) }
  const rules = currentTieRules()
  checkTie(t, rules)
  // Only new dates are checked: a line an older version saved wrong can still have its note changed.
  if ((t.from ?? '') !== (was.from ?? '') || (t.to ?? '') !== (was.to ?? '')) assertRange(t.from, t.to)
  // Both people, before and after: the entry belongs on every card the tie left or reached.
  const personIds = [...new Set([was.aId, was.bId, t.aId, t.bId])]
  return mutate(actor, { summary: summaryOf(t, rules), personIds, silentWhenUnchanged: true }, (c) => tieOfRow(c.update('ties', id, { ...columnsOf(t), updatedAt: Date.now() })))
}

export function removeTie(actor: Actor, id: string) {
  requireAccess(actor, 'genogram.delete')
  const row = getRow(id)
  if (!row) throw new OpError(404, `relationship ${id} not found`)
  const t = tieOfRow(row)
  mutate(actor, { summary: `${say('Delete')}: ${summaryOf(t, currentTieRules())}`, personIds: [t.aId, t.bId] }, (c) => c.remove('ties', id))
  return { id }
}

/** Every stored tie with this person at either end, inside a change: for deleting or merging a card. */
export const tieRowsOf = (personId: string) => getDb().select().from(schema.ties).where(or(eq(schema.ties.aId, personId), eq(schema.ties.bId, personId))).all()

/**
 * Repoints every tie of `dropId` to `keepId` inside a merge's change. A tie between the two becomes a tie to oneself and
 * goes; two ties that become the same one are united (lib/genogram-ties.ts › uniteTies), the twin removed.
 */
export function moveTies(c: Changes, keepId: string, dropId: string) {
  const kept = tieRowsOf(keepId).map(tieOfRow)
  for (const row of tieRowsOf(dropId)) {
    const moved = tieOfRow({ ...row, aId: row.aId === dropId ? keepId : row.aId, bId: row.bId === dropId ? keepId : row.bId })
    if (moved.aId === moved.bId) { c.remove('ties', row.id); continue }
    const united = uniteTies(kept, [moved])
    if (united.length > kept.length) {
      c.update('ties', row.id, { aId: moved.aId, bId: moved.bId, updatedAt: Date.now() })
      kept.push(moved)
      continue
    }
    const twin = united.find((u, i) => JSON.stringify(u) !== JSON.stringify(kept[i]))
    if (twin) {
      const i = united.indexOf(twin)
      c.update('ties', twin.id, { ...columnsOf(twin), updatedAt: Date.now() })
      kept[i] = twin
    }
    c.remove('ties', row.id)
  }
}

/**
 * Turns ties read from a file into this archive's, inside the import's change. `personOf` gives the archive's id for a
 * person of the file. A kind the archive does not know becomes `other`, its name put before the note, so nothing a file
 * says is lost; a file cannot open a sensitive kind to readers. With `unite`, a tie the archive already holds is not
 * written twice. Returns how many ties were dropped because a person they name is not in the file.
 */
export function tieImporter(c: Changes, opts: { unite: boolean }) {
  const rules = currentTieRules()
  const now = Date.now()
  return (list: { from: string; tie: ImportedTie }[], personOf: (xref: string) => string | undefined) => {
    let dropped = 0
    for (const { from, tie } of list) {
      const aId = personOf(from), bId = personOf(tie.with)
      if (!aId || !bId || aId === bId) { dropped++; continue }
      const known = rules.known(tie.kind)
      const label = (tie.label || tie.kind).trim()
      const note = known ? tie.note : [label, tie.note].filter(Boolean).join(': ')
      const kind = known ? tie.kind : 'other'
      const t = normaliseTie({
        aId, bId, kind, direction: tie.direction,
        ...(note ? { note } : {}), ...(tie.from ? { from: tie.from } : {}), ...(tie.to ? { to: tie.to } : {}), ...(tie.source ? { source: tie.source } : {}),
        ...(tie.certainty ? { certainty: tie.certainty } : {}),
        ...(tie.visibility && !(tie.visibility === 'readers' && rules.sensitive.has(kind)) ? { visibility: tie.visibility } : {}),
      }, directionRule(kind))
      if (kind === 'other' && !t.note) { dropped++; continue }
      if (opts.unite) {
        const have = [...tieRowsOf(aId)].map(tieOfRow)
        const united = uniteTies(have, [{ id: '', ...t }])
        if (united.length === have.length) {
          united.forEach((u, i) => { if (JSON.stringify(u) !== JSON.stringify(have[i])) c.update('ties', u.id, { ...columnsOf(u), updatedAt: now }) })
          continue
        }
      }
      c.insert('ties', { id: newId(), ...columnsOf(t), createdAt: now, updatedAt: now })
    }
    return { dropped }
  }
}
