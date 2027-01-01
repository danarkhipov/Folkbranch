// The history entry an operation leaves: what it changed, by whom, and which entry a call made.
import { AsyncLocalStorage } from 'node:async_hooks'
import { desc, eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { newId } from '../util/id'
import type { Actor } from './actor'
import type { Change } from './changes'

export interface Meta {
  summary: string
  personIds?: string[]
  /** Consecutive edits with the same key by one user merge into a single history entry. */
  key?: string
  /** A write which compares its full value can avoid a live event when it made no changes. */
  silentWhenUnchanged?: boolean
}

const COALESCE_MS = 10 * 60 * 1000

const historyScope = new AsyncLocalStorage<{ id: string | null }>()

/** Runs one call and says which history entry it made, even with other calls running beside it. */
export async function withHistoryScope<T>(fn: () => T | Promise<T>) {
  const scope = { id: null as string | null }
  const result = await historyScope.run(scope, fn)
  return { result, historyId: scope.id }
}

/** Runs something that is not part of the call around it: the entry it makes is not the one the call is told of. */
export const outsideHistoryScope = <T>(fn: () => T): T => historyScope.run(undefined as never, fn)

export function writeHistory(actor: Actor, meta: Meta, changes: Change[], undoOf?: string): string {
  const id = recordHistory(actor, meta, changes, undoOf)
  const scope = historyScope.getStore()
  if (scope) scope.id = id
  return id
}

function recordHistory(actor: Actor, meta: Meta, changes: Change[], undoOf?: string): string {
  const db = getDb()
  const now = Date.now()
  if (meta.key) {
    // Only onto the newest entry: merging past somebody else's edit would take it along on undo.
    const newest = db.select({ id: schema.history.id, key: schema.history.key }).from(schema.history).orderBy(desc(schema.history.at)).limit(1).get()
    const last = newest?.key === meta.key ? db.select().from(schema.history).where(eq(schema.history.id, newest.id)).get() : undefined
    const prev = last ? (JSON.parse(last.changes) as Change[]) : []
    // Typing on in one field is one step; the next field of the same card is another: a Ctrl+Z takes back what was just done, not a quarter of an hour of edits.
    const fieldsOf = (ch: Change) => Object.keys(ch.after ?? ch.before ?? {}).filter((k) => k !== 'id' && k !== 'updatedAt')
    const widens = changes.some((ch) => {
      const p = ch.before && ch.after ? prev.find((x) => x.table === ch.table && x.id === ch.id && x.before && x.after) : undefined
      return !!p && fieldsOf(ch).some((k) => !fieldsOf(p).includes(k))
    })
    // The assistant's edits stay apart: undoing one answer must not take the person's own edit along. A token's too: each of its calls is one deliberate step, and undo takes back that step only.
    if (!widens && !actor.assistant && !actor.tokenId && last && !last.actorName.includes('→') && last.key === meta.key && last.userId === actor.userId && (last.tokenId ?? undefined) === actor.tokenId && !last.undoneAt && now - last.at < COALESCE_MS) {
      const merged = [
        ...prev.filter((p) => !changes.some((ch) => ch.table === p.table && ch.id === p.id)),
        ...changes.map((ch) => {
          const p = prev.find((x) => x.table === ch.table && x.id === ch.id)
          return p ? { ...ch, before: p.before && ch.before ? { ...ch.before, ...p.before } : p.before, after: ch.after && { ...p.after, ...ch.after } } : ch
        }),
      ]
      db.update(schema.history).set({ at: now, changes: JSON.stringify(merged) }).where(eq(schema.history.id, last!.id)).run()
      return last!.id
    }
  }
  const id = newId()
  db.insert(schema.history).values({
    id,
    at: now,
    userId: actor.userId,
    actorName: actor.name,
    summary: meta.summary,
    personIds: JSON.stringify(meta.personIds ?? []),
    changes: JSON.stringify(changes),
    key: meta.key ?? null,
    undoOf: undoOf ?? null,
    tokenId: actor.tokenId ?? null,
  }).run()
  return id
}
