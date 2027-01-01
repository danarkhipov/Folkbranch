/**
 * `POST /api/v1/sync/push`: the outbox of a page (lib/sync/engine.ts) arrives here as a batch of changes, each with its own id.
 *
 * Each change goes through the same operation as its REST route (`dispatch` in lib/ops/proposals.ts, or the same function for
 * the chart's placements), so permissions, checks, history entries, undo and live events are the ones every other way in gets:
 * there is no second set of rules here. What this layer adds:
 *  - a receipt, written in the same transaction as the change (`withTransactionHook`), so the same change sent twice is
 *    answered from the receipt and never made twice;
 *  - temporary ids (`tmp_...`) a page gave a record it made offline, swapped for the real ones in later changes;
 *  - the order of changes to one record: after one fails in a batch, the later ones to the same record wait (`blocked`);
 *  - last writer wins for a single field of a card: a value someone else set meanwhile is written over (it stays in history,
 *    one undo away) and the answer says whose it was, so the page can say so. Lists still merge item by item.
 */
import { and, eq, or } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '@/lib/db'
import { type Actor, OpError, requireAccess, settlePages, withHistoryScope, withTransactionHook } from '@/lib/ops/core'
import { queuedFields } from '@/lib/ops/person-page-writes'
import { dispatch } from '@/lib/ops/proposals'
import { LISTS, OPS } from '@/lib/ops/registry'
import { recentChanges } from '@/lib/ops/history-rows'
import * as views from '@/lib/ops/views'
import type { PushResult } from '@/lib/sync/engine'
import { SYNC_PROTOCOL } from '@/lib/sync/protocol'
import { subtreeIds } from '@/lib/ops/pages'
import { Incompatible, upgrade } from './compat'
import { othersTyping } from './doc-store'
import { archiveEpoch, assertEpoch } from './epoch'
import { tieOfRow } from '@/lib/ops/ties'

/** What a page may send, and the operation each one is. Nothing else is accepted. */
export const SYNC_OPS: Record<string, string> = {
  'page.meta': 'update_page',
  'media.update': 'update_photo',
  'contact.update': 'contact.edit', // Screen only, no agent operation.
  'person.update': 'update_person',
  'tie.add': 'add_tie',
  'tie.update': 'update_tie',
  'tie.remove': 'remove_tie',
  'relation.add': 'add_relation',
  'relation.update': 'update_relation',
  'relation.remove': 'remove_relation',
  'person.delete': 'delete_person',
  'page.delete': 'delete_page',
}
/** Placements on the chart: not operations (they are not history), the same functions as their routes. */
const VIEW_OPS = new Set(['view.pin', 'view.unpinAll'])

export const MAX_BATCH = 100

/** A delete of a record already gone: done, nothing to do (a replay, or someone deleted it first). */
const gone = (table: 'ties' | 'persons' | 'pages', id: string) => !getDb().select({ id: schema[table].id }).from(schema[table]).where(eq(schema[table].id, id)).get()

/** The links that hang on a card: a delete takes them along, so a change in them since the page looked is worth a question. */
function linksOf(id: string) {
  const db = getDb()
  const pc = db.select({ id: schema.parentChild.id }).from(schema.parentChild).where(or(eq(schema.parentChild.parentId, id), eq(schema.parentChild.childId, id))).all().length
  const un = db.select({ id: schema.unions.id }).from(schema.unions).where(or(eq(schema.unions.aId, id), eq(schema.unions.bId, id))).all().length
  const ti = db.select({ id: schema.ties.id }).from(schema.ties).where(or(eq(schema.ties.aId, id), eq(schema.ties.bId, id))).all().length
  return pc + un + ti
}

/**
 * A delete is applied only to the record the page saw: a line, card or page changed since (or a page with pages added inside it,
 * or a card with new links) is not deleted blindly. The page is answered `conflict` with reason `conflict-delete` and asks the
 * person: keep it, or delete anyway (`force`). A delete without `seen` (a page of protocol 1) keeps its old meaning.
 */
function deleteGuard(name: string, p: Record<string, unknown>): string | null {
  const seen = p.seen as Record<string, unknown> | undefined
  if (!seen || p.force === true) return null
  const id = String(p.id)
  const db = getDb()
  if (name === 'tie.remove') {
    const row = db.select().from(schema.ties).where(eq(schema.ties.id, id)).get()
    const was = seen.tie as Record<string, unknown> | undefined
    if (!row || !was) return null
    const now = tieOfRow(row) as unknown as Record<string, unknown>
    const fields = ['aId', 'bId', 'kind', 'direction', 'note', 'from', 'to', 'source', 'certainty', 'visibility']
    return fields.some((k) => String(now[k] ?? '') !== String(was[k] ?? '')) ? 'the line was changed after you deleted it' : null
  }
  if (name === 'person.delete') {
    const row = db.select({ updatedAt: schema.persons.updatedAt }).from(schema.persons).where(eq(schema.persons.id, id)).get()
    if (!row) return null
    if (typeof seen.updatedAt === 'number' && row.updatedAt !== seen.updatedAt) return 'the card was changed after you deleted it'
    if (typeof seen.links === 'number' && linksOf(id) !== seen.links) return 'the card got other links after you deleted it'
    return null
  }
  if (name === 'page.delete') {
    const row = db.select({ updatedAt: schema.pages.updatedAt }).from(schema.pages).where(eq(schema.pages.id, id)).get()
    if (!row) return null
    if (typeof seen.updatedAt === 'number' && row.updatedAt !== seen.updatedAt) return 'the page was changed after you deleted it'
    if (Array.isArray(seen.ids) && subtreeIds(id).some((x) => !(seen.ids as unknown[]).includes(x))) return 'pages were added inside it after you deleted it'
    return null
  }
  return null
}

/** For a change to a record that is gone: the history entry that deleted it, so the page can offer to bring it back. */
function deletedBy(table: string, id: string) {
  for (const r of recentChanges(500))
    if (r.changes.some((c) => c.table === table && c.id === id && c.after === null)) return { historyId: r.id, by: r.actorName }
  return null
}
const TABLE_OF: Record<string, string> = { person: 'persons', tie: 'ties', page: 'pages', relation: 'parentChild' }

export const pushInput = z.object({
  clientId: z.string().max(80),
  /** The archive's epoch the page last heard (lib/sync-server/epoch.ts); none when it has not heard one yet. */
  epoch: z.string().max(40).nullish(),
  mutations: z.array(z.object({
    id: z.string().min(8).max(80),
    entity: z.string().max(40),
    op: z.string().max(40),
    key: z.string().max(200),
    payload: z.record(z.string(), z.unknown()),
    tempId: z.string().regex(/^tmp_[A-Za-z0-9_-]{4,40}$/).optional(),
  }).passthrough()).max(MAX_BATCH),
})

const TEMP = /^tmp_[A-Za-z0-9_-]{4,40}$/

function swapTemps(value: unknown, map: Map<string, string>): unknown {
  if (typeof value === 'string') return TEMP.test(value) ? map.get(value) ?? value : value
  if (Array.isArray(value)) return value.map((v) => swapTemps(v, map))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swapTemps(v, map)]))
  return value
}
function tempsIn(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string' && TEMP.test(value)) out.add(value)
  else if (Array.isArray(value)) value.forEach((v) => tempsIn(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => tempsIn(v, out))
  return out
}

const text = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v))

/** Who last set a field of a card, from the history: the name the page shows beside "changed by". */
function lastSetBy(personId: string, field: string): string | null {
  for (const r of recentChanges(200))
    if (r.changes.some((c) => c.table === 'persons' && c.id === personId && c.after && field in c.after)) return r.actorName
  return null
}

/**
 * A card's single fields: what the editor saw is compared with what stands now, as the REST route does, but a field changed
 * meanwhile is not refused. This change came later, so it wins; the value it replaces is named in the answer and stays in the
 * history. A list (facts, sources, tags, markers) keeps merging item by item, and one item changed both ways is still a conflict.
 */
function lastWriterWins(args: { id: string; patch: Record<string, unknown>; seen?: Record<string, unknown> }) {
  if (!args.seen) return { args, overwrote: [] as NonNullable<PushResult['overwrote']>, kept: [] as NonNullable<PushResult['kept']> }
  const row = getDb().select().from(schema.persons).where(eq(schema.persons.id, args.id)).get() as Record<string, unknown> | undefined
  if (!row) return { args, overwrote: [], kept: [] }
  const seen = { ...args.seen }
  const overwrote: NonNullable<PushResult['overwrote']> = []
  const kept: NonNullable<PushResult['kept']> = []
  for (const k of Object.keys(args.patch)) {
    if (!(k in seen)) continue
    if (LISTS.has(k)) {
      // An item this page removed that someone changed meanwhile stays (the list merge keeps their edit): the page is told, to decide.
      const list = (v: unknown) => { try { const x = typeof v === 'string' ? JSON.parse(v) : v; return Array.isArray(x) ? x as { id?: unknown }[] : [] } catch { return [] } }
      const mine = new Set(list(args.patch[k]).map((x) => x?.id))
      const now = new Map(list(row[k]).map((x) => [x?.id, JSON.stringify(x)]))
      for (const was of list(seen[k])) if (was?.id !== undefined && !mine.has(was.id) && now.has(was.id) && now.get(was.id) !== JSON.stringify(was)) kept.push({ field: k, id: String(was.id) })
      continue
    }
    if (text(row[k]) !== text(seen[k]) && text(row[k]) !== text(args.patch[k])) {
      overwrote.push({ field: k, theirs: row[k], by: lastSetBy(args.id, k) })
      delete seen[k]
    }
  }
  return { args: { ...args, seen }, overwrote, kept }
}

type Incoming = z.infer<typeof pushInput>['mutations'][number]

async function applyOne(actor: Actor, m: Incoming): Promise<Omit<PushResult, 'id'>> {
  const name = `${m.entity}.${m.op}`
  if (VIEW_OPS.has(name)) {
    const p = m.payload as { viewId?: string; personId?: string; x?: number | null; quiet?: boolean }
    if (typeof p.viewId !== 'string') throw new OpError(400, 'viewId')
    // Through the history like any change: Undo takes a card back where it was, and the page is told which entry to offer.
    const { historyId } = await withHistoryScope(() => (name === 'view.pin' ? views.setPin(actor, p.viewId!, { personId: p.personId, x: p.x ?? null, ...(p.quiet ? { quiet: true } : {}) }) : views.clearPins(actor, p.viewId!)))
    return { status: 'applied', result: { ok: true }, historyId }
  }
  const op = SYNC_OPS[name]
  if (!op) throw new OpError(400, `unknown kind of change: ${name}`)
  // Before anything is looked up: whether a record is there, and what it holds now, is told only to whoever may change it.
  requireAccess(actor, name === 'contact.update' ? 'contact.edit' : OPS[op].access)
  if (name === 'page.meta' || name === 'media.update' || name === 'contact.update' || (name === 'relation.update' && m.payload.seen !== undefined)) {
    const { result, historyId } = await withHistoryScope(() => queuedFields(actor, name, m.payload))
    return { status: 'applied', result: result ?? { ok: true }, historyId }
  }
  // Deletes: done already, or changed since the page looked (docs/UPDATE-SAFETY.md, "Deletes across an update").
  if (name === 'tie.remove' || name === 'person.delete' || name === 'page.delete') {
    const table = name === 'tie.remove' ? 'ties' : name === 'person.delete' ? 'persons' : 'pages'
    if (gone(table, String(m.payload.id))) return { status: 'applied', result: { gone: true } }
    // What the person typed there themselves a moment ago is no reason to ask; what somebody else is typing now is.
    if (name === 'page.delete' && othersTyping(actor.userId, subtreeIds(String(m.payload.id)))) settlePages()
    const why = deleteGuard(name, m.payload)
    if (why) return { status: 'conflict', httpStatus: 409, error: why, conflict: 'delete' }
    const { seen: _s, force: _f, ...args } = m.payload
    void _s; void _f
    const { result, historyId } = await withHistoryScope(() => dispatch(actor, op, args))
    return { status: 'applied', result, historyId }
  }
  if (name !== 'person.update') {
    const { result, historyId } = await withHistoryScope(() => dispatch(actor, op, m.payload))
    return { status: 'applied', result, historyId }
  }
  // The field may change between the look above and the write (another change arrives while this one is prepared): the write
  // then refuses as a whole, nothing is kept, and the look is taken again.
  for (let attempt = 0; ; attempt++) {
    const { args, overwrote, kept } = lastWriterWins(m.payload as Parameters<typeof lastWriterWins>[0])
    try {
      const { result, historyId } = await withHistoryScope(() => dispatch(actor, op, args))
      return { status: 'applied', result, historyId, ...(overwrote.length ? { overwrote } : {}), ...(kept.length ? { kept } : {}) }
    } catch (e) {
      const field = e instanceof OpError && e.status === 409 ? /^changed by someone else meanwhile: (\w+)$/.exec(e.message)?.[1] : undefined
      if (!field || LISTS.has(field) || attempt >= 3) throw e
    }
  }
}

/** How a refusal reads: in English for programs; the route passes the reader's language for a page. */
type Wording = (error: string | OpError) => string
const inEnglish: Wording = (error) => (typeof error === 'string' ? error : error.message)

const failureOf = (id: string, e: unknown, m: Incoming | undefined, reword: Wording): PushResult => {
  if (e instanceof Incompatible) return { id, status: 'rejected', httpStatus: 426, error: reword(e.message) }
  if (e instanceof OpError) {
    // A change to a record someone deleted: said with who deleted it and how to bring it back (an undo of that entry).
    const was = e.status === 404 && m && TABLE_OF[m.entity] && typeof m.payload.id === 'string' ? deletedBy(TABLE_OF[m.entity], m.payload.id) : null
    return { id, status: e.status === 409 ? 'conflict' : 'rejected', httpStatus: e.status, error: reword(e), ...(was ? { deleted: was } : {}) }
  }
  if (e instanceof z.ZodError) return { id, status: 'rejected', httpStatus: 400, error: e.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ') }
  throw e
}

/** Applies a batch in order; one answer per change. A server error (not a refusal) ends the batch: the rest are tried again later. */
export async function push(actor: Actor, raw: unknown, protocol = SYNC_PROTOCOL, reword: Wording = inEnglish): Promise<{ results: PushResult[]; epoch: string }> {
  requireAccess(actor, 'app.use')
  const { mutations: sent, epoch: heard } = pushInput.parse(raw)
  // The archive was restored or replaced since this page last heard from it: nothing in the batch is applied (Restored, 410).
  assertEpoch(heard)
  // Older pages' changes in today's shape (lib/sync-server/compat.ts); one that has none is refused with its reason, kept by the page.
  const refused = new Map<string, PushResult>()
  const mutations = sent.map((m) => { try { return { ...m, ...upgrade(m, protocol) } } catch (e) { refused.set(m.id, failureOf(m.id, e, undefined, reword)); return m } })
  const db = getDb()
  const r = schema.syncReceipts
  const results: PushResult[] = []
  const failedKeys = new Set<string>()
  const temps = new Map<string, string>()
  for (const m of mutations) {
    const known = db.select().from(r).where(eq(r.id, m.id)).get()
    if (known) {
      // The same change again: answered from its receipt. Another account's id is not theirs to read.
      if (known.userId !== actor.userId) { results.push({ id: m.id, status: 'rejected', httpStatus: 409, error: reword('this change id belongs to someone else') }); continue }
      if (known.tempId && known.realId) temps.set(known.tempId, known.realId)
      results.push({ id: m.id, status: 'duplicate', ...(known.result ? JSON.parse(known.result) : {}) })
      continue
    }
    if (refused.has(m.id)) { results.push(refused.get(m.id)!); failedKeys.add(m.key); continue }
    if (failedKeys.has(m.key)) { results.push({ id: m.id, status: 'blocked' }); continue }
    // Temporary names made in an earlier batch.
    for (const t of tempsIn(m.payload)) if (!temps.has(t)) {
      const made = db.select({ realId: r.realId }).from(r).where(and(eq(r.userId, actor.userId), eq(r.tempId, t))).get()
      if (made?.realId) temps.set(t, made.realId)
    }
    const payload = swapTemps(m.payload, temps) as Record<string, unknown>
    const receipt = () => { db.insert(r).values({ id: m.id, userId: actor.userId, at: Date.now(), tempId: m.tempId ?? null }).onConflictDoNothing().run() }
    try {
      const { result: done, ran } = await withTransactionHook(receipt, () => applyOne(actor, { ...m, payload }))
      // A delete held back for the person (`conflict`) is not done: no receipt, so the same change can be sent again with `force`.
      if (done.status !== 'applied') { failedKeys.add(m.key); results.push({ id: m.id, ...done }); continue }
      // An operation that wrote nothing at all (it found nothing to change) gets its receipt now.
      if (!ran) receipt()
      const realId = m.tempId ? (done.result as { id?: unknown } | undefined)?.id : undefined
      const answer: PushResult = { id: m.id, ...done, ...(typeof realId === 'string' ? { realId } : {}) }
      if (m.tempId && typeof realId === 'string') temps.set(m.tempId, realId)
      const kept = Object.fromEntries(Object.entries(answer).filter(([k]) => k !== 'id' && k !== 'status'))
      db.update(r).set({ result: JSON.stringify(kept), realId: typeof realId === 'string' ? realId : null }).where(eq(r.id, m.id)).run()
      results.push(answer)
    } catch (e) {
      failedKeys.add(m.key)
      try {
        results.push(failureOf(m.id, e, m, reword))
      } catch {
        // Not a refusal: the server is in trouble. What is answered so far stands; the rest is sent again.
        console.error(e)
        break
      }
    }
  }
  return { results, epoch: archiveEpoch() }
}
