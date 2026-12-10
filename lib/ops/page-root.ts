// The one-root rule of a person's pages, for the write path: see lib/page-root.ts for what it is and docs/MIGRATIONS.md for why.
import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { lastPosition, rootOf, singleRootPlan, topLevel, type RootRow } from '../page-root'

type Db = ReturnType<typeof getDb>

export function rowsOf(db: Db, personId: string): RootRow[] {
  const p = schema.pages
  return db.select({ id: p.id, parentPageId: p.parentPageId, position: p.position }).from(p).where(eq(p.personId, personId)).all()
}

/** Where a page that asks for "no parent" goes instead: inside the person's root, last. Null when there is no root yet (it becomes it). */
export function intoRoot(db: Db, personId: string, except?: string): { parentPageId: string; position: number } | null {
  const all = rowsOf(db, personId)
  const rows = all.filter((r) => r.id !== except)
  const root = rootOf(rows)
  return root ? { parentPageId: root.id, position: lastPosition(rows, root) } : null
}

/** Is this page's parent a real page of the same person? */
export function nested(db: Db, personId: string, parentPageId: string | null | undefined): boolean {
  return !!parentPageId && rowsOf(db, personId).some((r) => r.id === parentPageId)
}

/** The person's pages as a tree with one root, after something that could have left several (a merge, an undo). Returns the moves made. */
export function settleRoot(c: { update: (table: 'pages', id: string, patch: Record<string, unknown>) => unknown }, db: Db, personId: string, prefer?: string) {
  const { moves } = singleRootPlan(rowsOf(db, personId), prefer)
  for (const m of moves) c.update('pages', m.id, { parentPageId: m.parentPageId, position: m.position })
  return moves.length
}

export { topLevel }
