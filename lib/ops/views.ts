// Saved ways to look at the family. They change what is drawn and where, never who is related to whom.
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { announceChange } from '../live'
import type { Scope } from '../graph/select'
import { Actor, mutate, newId, OpError, requireRole, seesOnlyPublic } from './core'
import { say, tell } from './app-config'
import { hiddenPeople } from './people'

export const MAIN_VIEW = 'main'
const MAX_PINS = 5000

export interface ChartView { id: string; name: string; scope: Scope; focusId: string | null; collapsed: string[]; pins: Record<string, number>; updatedAt: number }

export const viewInput = z.object({
  name: z.string().trim().min(1).max(80),
  scope: z.enum(['all', 'ancestors', 'descendants', 'near']),
  focusId: z.string().max(40).nullable(),
  collapsed: z.array(z.string().max(40)).max(MAX_PINS),
  pins: z.record(z.string().max(40), z.number().finite()).optional(),
})
/** `quiet`: a card placed as part of another change (a person added at a point on the chart) is not a step of its own to take back. */
const pinInput = z.object({ personId: z.string().max(40), x: z.number().finite().nullable(), quiet: z.boolean().optional() })

const shape = (r: typeof schema.views.$inferSelect): ChartView => ({ id: r.id, name: r.name, scope: r.scope as Scope, focusId: r.focusId, collapsed: JSON.parse(r.collapsed), pins: JSON.parse(r.pins), updatedAt: r.updatedAt })

/** A reader does not get a view built around someone hidden from them: its name could say who. */
export function listViews(actor: Actor): ChartView[] {
  const rows = getDb().select().from(schema.views).all().map(shape)
  // Someone with a link gets the cards as placed, not the names the family gave its other views.
  if (actor.guest) return rows.filter((v) => v.id === (actor.guest!.viewId ?? MAIN_VIEW)).map((v) => ({ ...v, id: MAIN_VIEW, name: '', scope: 'all', focusId: null, collapsed: [] }))
  if (!seesOnlyPublic(actor)) return rows
  const hidden = hiddenPeople(actor)
  return rows.filter((v) => !v.focusId || !hidden.has(v.focusId))
}

// What a hand changes on the chart is written through the history, like everything else on it: Ctrl+Z, the History panel and
// the notice's Undo all take it back, and Redo brings it back. (A card moved is one entry however many small drags it took.)
export function createView(actor: Actor, input: unknown) {
  requireRole(actor, 'editor')
  const v = viewInput.parse(input)
  // A branch with no person to start from would quietly show everyone.
  if (v.scope !== 'all' && !v.focusId) throw new OpError(400, tell('A branch needs a person to start from'))
  const id = newId()
  mutate(actor, { summary: `${say('Chart view')}: ${v.name}` }, (c) => { c.insert('views', { id, name: v.name, scope: v.scope, focusId: v.focusId, collapsed: JSON.stringify(v.collapsed), pins: JSON.stringify(v.pins ?? {}), createdBy: actor.userId, updatedAt: Date.now() }) })
  return { id }
}

export function deleteView(actor: Actor, id: string) {
  requireRole(actor, 'editor')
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
  announceChange()
}

export function setPin(actor: Actor, viewId: string, input: unknown) {
  requireRole(actor, 'editor')
  const { personId, x, quiet } = pinInput.parse(input)
  if (quiet) return pinQuietly(viewId, actor, personId, x)
  // Each pointer release is a distinct destination, even for the same card.
  writePin(actor, viewId, personId, x)
}

export function clearPins(actor: Actor, viewId: string) {
  requireRole(actor, 'editor')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, viewId)).get()
  if (!row) return
  mutate(actor, { summary: `${say('Chart view')}: ${say('Put the cards back in place')}`, silentWhenUnchanged: true }, (c) => { if (row.pins !== '{}') c.update('views', viewId, { pins: '{}', updatedAt: Date.now() }) })
}

// What an agent changes on the chart: the same rows, with the checks an agent's input needs.
const MAX_X = 100_000

/** What a viewer may be told about a view: no card hidden from them, and no name that could say who. */
export function describeViews(actor: Actor) {
  const hidden = seesOnlyPublic(actor) ? hiddenPeople(actor) : new Set<string>()
  return listViews(actor).map((v) => ({
    id: v.id, name: v.name, scope: v.scope, focusId: v.focusId,
    collapsed: v.collapsed.filter((id) => !hidden.has(id)),
    pins: Object.fromEntries(Object.entries(v.pins).filter(([id]) => !hidden.has(id))),
  }))
}

export function agentCreateView(actor: Actor, input: unknown) {
  requireRole(actor, 'editor')
  const v = viewInput.parse(input)
  if (v.scope !== 'all' && !v.focusId) throw new OpError(400, tell('A branch needs a person to start from'))
  const db = getDb()
  for (const pid of [v.focusId, ...v.collapsed].filter((x): x is string => !!x)) if (!db.select({ id: schema.persons.id }).from(schema.persons).where(eq(schema.persons.id, pid)).get()) throw new OpError(404, `person ${pid} not found`)
  if (db.select({ id: schema.views.id }).from(schema.views).all().length >= 200) throw new OpError(400, 'too many views')
  const id = newId()
  mutate(actor, { summary: `${say('Chart view')}: ${v.name}` }, (c) => { c.insert('views', { id, name: v.name, scope: v.scope, focusId: v.focusId, collapsed: JSON.stringify(v.collapsed), pins: JSON.stringify(v.pins ?? {}), createdBy: actor.userId, updatedAt: Date.now() }) })
  return { id }
}

export function agentDeleteView(actor: Actor, id: string) {
  requireRole(actor, 'editor')
  if (id === MAIN_VIEW) throw new OpError(400, 'the main chart cannot be deleted')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, id)).get()
  if (!row) throw new OpError(404, `view ${id} not found`)
  mutate(actor, { summary: `${say('Delete')}: ${say('Chart view')} ${row.name}` }, (c) => c.remove('views', id))
}

export function agentPinCard(actor: Actor, viewId: string, personId: string, x: number | null) {
  requireRole(actor, 'editor')
  if (x !== null && (!Number.isFinite(x) || Math.abs(x) > MAX_X)) throw new OpError(400, `x must be a number between -${MAX_X} and ${MAX_X}`)
  const db = getDb()
  if (!db.select({ id: schema.persons.id }).from(schema.persons).where(eq(schema.persons.id, personId)).get()) throw new OpError(404, `person ${personId} not found`)
  writePin(actor, viewId, personId, x)
}

export function agentClearPins(actor: Actor, viewId: string) {
  requireRole(actor, 'editor')
  const row = getDb().select().from(schema.views).where(eq(schema.views.id, viewId)).get()
  if (!row) { if (viewId === MAIN_VIEW) return; throw new OpError(404, `view ${viewId} not found`) }
  mutate(actor, { summary: `${say('Chart view')}: ${say('Put the cards back in place')}`, silentWhenUnchanged: true }, (c) => { if (row.pins !== '{}') c.update('views', viewId, { pins: '{}', updatedAt: Date.now() }) })
}

const viewPatch = z.object({
  name: z.string().trim().min(1).max(80),
  scope: z.enum(['all', 'ancestors', 'descendants', 'near']),
  focusId: z.string().max(40).nullable(),
  collapsed: z.array(z.string().max(40)).max(MAX_PINS),
}).partial()

/** Renames a saved view or moves it to another person, scope or set of folded branches; the cards placed by hand stay. */
export function agentUpdateView(actor: Actor, id: string, raw: unknown) {
  requireRole(actor, 'editor')
  if (id === MAIN_VIEW) throw new OpError(400, 'the main chart has no name or scope to change: save a view with create_view, or open a person on the screen')
  const patch = viewPatch.parse(raw)
  if (!Object.keys(patch).length) throw new OpError(400, 'nothing to change')
  const db = getDb()
  const row = db.select().from(schema.views).where(eq(schema.views.id, id)).get()
  if (!row) throw new OpError(404, `view ${id} not found`)
  const next = { name: patch.name ?? row.name, scope: patch.scope ?? row.scope, focusId: patch.focusId === undefined ? row.focusId : patch.focusId, collapsed: patch.collapsed ?? (JSON.parse(row.collapsed) as string[]) }
  if (next.scope !== 'all' && !next.focusId) throw new OpError(400, tell('A branch needs a person to start from'))
  for (const pid of [next.focusId, ...next.collapsed].filter((x): x is string => !!x)) if (!db.select({ id: schema.persons.id }).from(schema.persons).where(eq(schema.persons.id, pid)).get()) throw new OpError(404, `person ${pid} not found`)
  mutate(actor, { summary: `${say('Chart view')}: ${next.name}`, silentWhenUnchanged: true }, (c) => {
    c.update('views', id, { name: next.name, scope: next.scope, focusId: next.focusId, collapsed: JSON.stringify(next.collapsed), updatedAt: Date.now() })
  })
}
