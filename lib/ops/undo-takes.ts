// What a program's undo would take away. A token takes back its own changes at once, but not everything that is its own in the
// history is its own work: undoing its undo of a deletion deletes again, and undoing something it added also removes what others
// have since built on it. Those are met as the deletion they are (`Def.takes`), and wait for a person.
import { and, eq, isNull, ne, or, sql } from 'drizzle-orm'
import type { Action } from '../access/policy'
import { getDb, schema } from '../db'
import type { Actor, Change } from './core'
import { factKeys } from './people'
import { lostOnCard, taken, type Taken } from './takes-away'

const AS: Partial<Record<Change['table'], Action>> = { persons: 'person.delete', parentChild: 'relation.delete', unions: 'relation.delete', ties: 'genogram.delete', pages: 'page.delete' }

const list = (v: unknown) => JSON.parse(typeof v === 'string' && v ? v : '[]')
const card = (row: Record<string, unknown>) => ({ facts: list(row.facts), tags: list(row.tags), claims: list(row.claims) })

/** Whether a change that stands, put back to how it was, drops an item of a card or takes a link from someone. */
function drops(ch: Change) {
  const now = ch.after!, was = ch.before!
  if (ch.table === 'persons') return lostOnCard(card(now), card(was), factKeys(card(now).facts)).length > 0
  return (ch.table === 'parentChild' || ch.table === 'unions') && ['parentId', 'childId', 'aId', 'bId'].some((k) => k in now && now[k] !== was[k])
}

export function takenByUndo(actor: Actor, historyId: string): Taken | undefined {
  const h = schema.history, db = getDb()
  const entry = db.select({ summary: h.summary, changes: h.changes, undoOf: h.undoOf, tokenId: h.tokenId, rowid: sql<number>`rowid` }).from(h).where(eq(h.id, historyId)).get()
  // Anyone else's change is refused when the undo runs.
  if (!entry || !actor.tokenId || entry.tokenId !== actor.tokenId) return undefined
  const others = (id: string) => !!db.select({ id: h.id }).from(h).where(and(sql`rowid > ${entry.rowid}`, isNull(h.undoneAt), or(isNull(h.tokenId), ne(h.tokenId, actor.tokenId!)), sql`instr(${h.changes}, ${`"${id}"`})`)).limit(1).get()
  for (const ch of JSON.parse(entry.changes) as Change[]) {
    if (ch.before ? !!entry.undoOf && !!ch.after && drops(ch) : !!entry.undoOf || others(ch.id)) return taken(ch.before && ch.table === 'persons' ? 'person.delete_part' : AS[ch.table] ?? 'person.delete_part', [entry.summary])
  }
  return undefined
}
