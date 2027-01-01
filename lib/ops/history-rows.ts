// Reading what history entries changed without filling the memory. An import of twenty thousand people is one entry with every
// row in it: read whole, it takes all a small server has, only to say "20,000 people".
import { desc, eq, sql } from 'drizzle-orm'
import { getDb, schema } from '../db'

const h = schema.history

/** The most an entry may hold to be read whole, in bytes. */
export const WHOLE_ENTRY = 4 * 1024 * 1024

/** The entry's changes as stored, or null when they are too large to read. octet_length answers from the row's header, without reading the text. */
export const wholeChanges = sql<string | null>`case when octet_length(${h.changes}) <= ${WHOLE_ENTRY} then ${h.changes} end`

/** Whether an entry small enough to read mentions an id in what it changed. */
export const changesMention = (id: string) => sql<number>`case when octet_length(${h.changes}) <= ${WHOLE_ENTRY} then instr(${h.changes}, ${`"${id}"`}) else 0 end`

export interface StoredChange { table: string; id: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }

/** Every change of a story's `keepPrivate`, oldest first, and what it was before; in the order the entries were written. */
export const privacyChanges = (storyId: string) =>
  getDb().select({ order: sql<number>`rowid`, changes: h.changes }).from(h).where(sql`${changesMention(storyId)} > 0 and instr(${h.changes}, '"keepPrivate"') > 0`).orderBy(sql`rowid`).all()
    .flatMap((r) => (JSON.parse(r.changes) as StoredChange[]).filter((c) => c.table === 'stories' && c.id === storyId && c.before && 'keepPrivate' in c.before).map((c) => ({ order: r.order, was: !!c.before!.keepPrivate })))

/** The newest entries still in effect, one read at a time, without the ones too large to read. */
export function* recentChanges(limit: number): Generator<{ id: string; actorName: string; changes: StoredChange[] }> {
  const db = getDb()
  const rows = db.select({ id: h.id, actorName: h.actorName, undoneAt: h.undoneAt }).from(h).orderBy(desc(h.at)).limit(limit).all()
  for (const r of rows) {
    if (r.undoneAt) continue
    const text = db.select({ changes: wholeChanges }).from(h).where(eq(h.id, r.id)).get()?.changes
    if (text) yield { id: r.id, actorName: r.actorName, changes: JSON.parse(text) }
  }
}
