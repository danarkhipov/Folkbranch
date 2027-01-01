// Saved ways to look at the family. They change what is drawn and where, never who is related to whom.
import { eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { announceChange } from '../live'
import { CHART_SCOPES } from '../types'
import type { Scope } from '../graph/select'
import { type Actor, mutate, newId, OpError, requireAccess, seesOnlyPublic } from './core'
import { say, tell } from './app-config'
import { visiblePersonIds } from './people'
import { withoutWidening } from './share-scope'

export const MAIN_VIEW = 'main'
const MAX_PINS = 5000
const MAX_X = 100_000

export interface ChartView { id: string; name: string; scope: Scope; focusId: string | null; collapsed: string[]; pins: Record<string, number>; updatedAt: number }

export const viewInput = z.object({
  name: z.string().trim().min(1).max(80),
  scope: z.enum(CHART_SCOPES),
  focusId: z.string().max(40).nullable(),
  collapsed: z.array(z.string().max(40)).max(MAX_PINS),
  pins: z.record(z.string().max(40), z.number().finite()).refine((pins) => Object.keys(pins).length <= MAX_PINS, 'too many placed by hand').optional(),
})
/** `quiet`: a card placed as part of another change (a person added at a point on the chart) is not a step of its own to take back. */
const pinInput = z.object({ personId: z.string().max(40), x: z.number().finite().nullable(), quiet: z.boolean().optional() })

const shape = (r: typeof schema.views.$inferSelect): ChartView => ({ id: r.id, name: r.name, scope: r.scope as Scope, focusId: r.focusId, collapsed: JSON.parse(r.collapsed), pins: JSON.parse(r.pins), updatedAt: r.updatedAt })

/** A reader does not get a view built around someone hidden from them: its name could say who. */
export function listViews(actor: Actor): ChartView[] {
  const rows = getDb().select().from(schema.views).all().map(shape)
  if (!actor.guest && !seesOnlyPublic(actor)) return rows
  const visible = visiblePersonIds(actor)
  const guest = actor.guest
  // A link shows only the placement of visible cards in the shared view.
  return rows.filter((v) => guest ? v.id === (guest.viewId ?? MAIN_VIEW) : !v.focusId || visible.has(v.focusId)).map((v) => {
    const pins = Object.fromEntries(Object.entries(v.pins).filter(([id]) => visible.has(id)))
    if (guest) return { ...v, id: MAIN_VIEW, name: '', scope: 'all' as const, focusId: null, collapsed: [], pins }
    return { ...v, collapsed: v.collapsed.filter((id) => visible.has(id)), pins }
  })
}

// What a hand changes on the chart is written through the history, like everything else on it: Ctrl+Z, the History panel and
// the notice's Undo all take it back, and Redo brings it back. (A card moved is one entry however many small drags it took.)
export function createView(actor: Actor, input: unknown) {
  requireAccess(actor, 'view.edit')
  const v = viewInput.parse(input)
  // A branch with no person to start from would quietly show everyone.
  if (v.scope !== 'all' && !v.focusId) throw new OpError(400, tell('A branch needs a person to start from'))
  return insertView(actor, v)
}

function insertView(actor: Actor, v: z.infer<typeof viewInput>) {
  const id = newId()
  mutate(actor, { summary: `${say('Chart view')}: ${v.name}` }, (c) => { c.insert('views', { id, name: v.name, scope: v.scope, focusId: v.focusId, collapsed: JSON.stringify(v.collapsed), pins: JSON.stringify(v.pins ?? {}), createdBy: actor.userId, updatedAt: Date.now() }) })
  return { id }
}

export function deleteView(actor: Actor, id: string) {
  requireAccess(actor, 'view.delete')
  if (id === MAIN_VIEW) throw new OpError(400, 'the main chart cannot be deleted')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, id)).get()
  if (!row) return
  mutate(actor, { summary: `${say('Delete')}: ${say('Chart view')} ${row.name}` }, (c) => c.remove('views', id))
}

/** One card at a time and read inside the write, so two people moving different cards both keep their change. */
function writePin(actor: Actor, viewId: string, personId: string, x: number | null) {
  const db = getDb()
  mutate(actor, { summary: `${say('Chart view')}: ${x === null ? say('Put the cards back in place') : say('The card moved. The family links did not change')}`, personIds: [personId], silentWhenUnchanged: true }, (c) => {
    const row = db.select().from(schema.views).where(eq(schema.views.id, viewId)).get()
    if (!row && viewId !== MAIN_VIEW) throw new OpError(404, `view ${viewId} not found`)
    const pins = row ? (JSON.parse(row.pins) as Record<string, number>) : {}
    if (x === null) delete pins[personId]
    else pins[personId] = x
    if (Object.keys(pins).length > MAX_PINS) throw new OpError(400, 'too many placed by hand')
    if (row) c.update('views', viewId, { pins: JSON.stringify(pins), updatedAt: Date.now() })
    else c.insert('views', { id: MAIN_VIEW, name: '', scope: 'all', focusId: null, collapsed: '[]', pins: JSON.stringify(pins), createdBy: actor.userId, updatedAt: Date.now() })
  })
}

function pinQuietly(viewId: string, actor: Actor, personId: string, x: number | null) {
  const db = getDb()
  db.transaction(() => {
    const row = db.select().from(schema.views).where(eq(schema.views.id, viewId)).get()
    if (!row && viewId !== MAIN_VIEW) throw new OpError(404, 'not found')
    const pins = row ? (JSON.parse(row.pins) as Record<string, number>) : {}
    if (x === null) delete pins[personId]
    else pins[personId] = x
    if (Object.keys(pins).length > MAX_PINS) throw new OpError(400, 'too many placed by hand')
    if (row) db.update(schema.views).set({ pins: JSON.stringify(pins), updatedAt: Date.now() }).where(eq(schema.views.id, viewId)).run()
    else db.insert(schema.views).values({ id: MAIN_VIEW, pins: JSON.stringify(pins), createdBy: actor.userId, updatedAt: Date.now() }).run()
  })
  announceChange('views')
}

export function setPin(actor: Actor, viewId: string, input: unknown) {
  requireAccess(actor, 'view.edit')
  const { personId, x, quiet } = pinInput.parse(input)
  if (quiet) return pinQuietly(viewId, actor, personId, x)
  // Each pointer release is a distinct destination, even for the same card.
  writePin(actor, viewId, personId, x)
}

/** Whose cards were placed by hand in a view. */
export const pinnedIn = (viewId: string) => Object.keys(JSON.parse(getDb().select({ pins: schema.views.pins }).from(schema.views).where(eq(schema.views.id, viewId)).get()?.pins ?? '{}') as Record<string, number>)

export function clearPins(actor: Actor, viewId: string) {
  requireAccess(actor, 'view.edit')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, viewId)).get()
  if (!row) return
  mutate(actor, { summary: `${say('Chart view')}: ${say('Put the cards back in place')}`, silentWhenUnchanged: true }, (c) => { if (row.pins !== '{}') c.update('views', viewId, { pins: '{}', updatedAt: Date.now() }) })
}

// What an agent changes on the chart: the same rows, with the checks an agent's input needs.
export function describeViews(actor: Actor) {
  return listViews(actor).map(({ id, name, scope, focusId, collapsed, pins }) => ({ id, name, scope, focusId, collapsed, pins }))
}

function checkPeople(ids: string[]) {
  if (!ids.length) return
  const db = getDb()
  // Stay within SQLite's variable limit even on a large imported tree.
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 500) {
    const batch = unique.slice(i, i + 500)
    const rows = db.select({ id: schema.persons.id }).from(schema.persons).where(inArray(schema.persons.id, batch)).all()
    const known = new Set(rows.map((p) => p.id))
    for (const id of batch) if (!known.has(id)) throw new OpError(404, `person ${id} not found`)
  }
}

export function agentCreateView(actor: Actor, input: unknown) {
  requireAccess(actor, 'view.edit')
  const v = viewInput.parse(input)
  if (v.scope !== 'all' && !v.focusId) throw new OpError(400, tell('A branch needs a person to start from'))
  const db = getDb()
  if (Object.values(v.pins ?? {}).some((x) => Math.abs(x) > MAX_X)) throw new OpError(400, 'card position outside the chart')
  checkPeople([...(v.focusId ? [v.focusId] : []), ...v.collapsed, ...Object.keys(v.pins ?? {})])
  if (db.select({ id: schema.views.id }).from(schema.views).all().length >= 200) throw new OpError(400, 'too many views')
  return insertView(actor, v)
}

export function agentDeleteView(actor: Actor, id: string) {
  requireAccess(actor, 'view.delete')
  if (id === MAIN_VIEW) throw new OpError(400, 'the main chart cannot be deleted')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, id)).get()
  if (!row) throw new OpError(404, `view ${id} not found`)
  mutate(actor, { summary: `${say('Delete')}: ${say('Chart view')} ${row.name}` }, (c) => c.remove('views', id))
}

export function agentPinCard(actor: Actor, viewId: string, personId: string, x: number | null) {
  requireAccess(actor, 'view.edit')
  if (x !== null && (!Number.isFinite(x) || Math.abs(x) > MAX_X)) throw new OpError(400, `x must be a number between -${MAX_X} and ${MAX_X}`)
  const db = getDb()
  if (!db.select({ id: schema.persons.id }).from(schema.persons).where(eq(schema.persons.id, personId)).get()) throw new OpError(404, `person ${personId} not found`)
  writePin(actor, viewId, personId, x)
}

export function agentClearPins(actor: Actor, viewId: string) {
  requireAccess(actor, 'view.edit')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, viewId)).get()
  if (!row) { if (viewId === MAIN_VIEW) return; throw new OpError(404, `view ${viewId} not found`) }
  mutate(actor, { summary: `${say('Chart view')}: ${say('Put the cards back in place')}`, silentWhenUnchanged: true }, (c) => { if (row.pins !== '{}') c.update('views', viewId, { pins: '{}', updatedAt: Date.now() }) })
}

export const viewPatch = viewInput.omit({ pins: true }).partial().strict()

/** Renames a saved view or moves it to another person, scope or set of folded branches; the cards placed by hand stay. */
export function agentUpdateView(actor: Actor, id: string, raw: unknown) {
  requireAccess(actor, 'view.edit')
  if (id === MAIN_VIEW) throw new OpError(400, 'the main chart has no name or scope to change: save a view with create_view, or open a person on the screen')
  const patch = viewPatch.parse(raw)
  if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
  const db = getDb()
  const row = db.select().from(schema.views).where(eq(schema.views.id, id)).get()
  if (!row) throw new OpError(404, `view ${id} not found`)
  const next = { name: patch.name ?? row.name, scope: patch.scope ?? row.scope, focusId: patch.focusId === undefined ? row.focusId : patch.focusId, collapsed: patch.collapsed ?? (JSON.parse(row.collapsed) as string[]) }
  if (next.scope !== 'all' && !next.focusId) throw new OpError(400, tell('A branch needs a person to start from'))
  checkPeople([...(next.focusId ? [next.focusId] : []), ...next.collapsed])
  withoutWidening(actor, () => mutate(actor, { summary: `${say('Chart view')}: ${next.name}`, silentWhenUnchanged: true }, (c) => {
    c.update('views', id, { name: next.name, scope: next.scope, focusId: next.focusId, collapsed: JSON.stringify(next.collapsed), updatedAt: Date.now() })
  }))
}
