// A person has ONE main page, the one the biography is written on, and every other page of theirs lives inside it. Released versions
// let people make several pages at the top level; this is the rule that tells which one stays the root and where the others go.
// Pure arithmetic on rows, with no database in it, so the data migration, the write path and the client all agree.

export interface RootRow { id: string; parentPageId: string | null; position: number }

/** A page is at the top level when it has no parent, or its parent is not one of this person's pages (an older version allowed that). */
export function topLevel<T extends RootRow>(rows: T[]): T[] {
  const ids = new Set(rows.map((r) => r.id))
  return rows.filter((r) => !r.parentPageId || !ids.has(r.parentPageId))
}

const byOrder = (a: RootRow, b: RootRow) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * The root of one person's pages: their first top-level page by position, then by id. No version kept a flag or a kind for the
 * biography page (it was only ever the first page made, at the top), and a title is no sign (it is free text in any language), so
 * position is the one thing that always says which page came first. Null when the person has no pages at the top level.
 */
export function rootOf<T extends RootRow>(rows: T[], prefer?: string): T | null {
  const tops = topLevel(rows)
  return tops.find((r) => r.id === prefer) ?? [...tops].sort(byOrder)[0] ?? null
}

/** The position after everything already inside `parent`, one step on, so a page put there stands last. */
export function lastPosition(rows: RootRow[], parent: RootRow): number {
  const ids = new Set(rows.map((r) => r.id))
  return Math.max(parent.position, ...rows.filter((r) => r.parentPageId === parent.id && ids.has(r.id)).map((r) => r.position)) + 1
}

/**
 * What it takes to make `rows` (one person's pages) a tree with one root: every top-level page that is not the root goes inside the
 * root, after the root's own pages, in the order they had. Their own subtrees are not touched. Nothing to do: an empty list.
 */
export function singleRootPlan<T extends RootRow>(rows: T[], prefer?: string): { root: T | null; moves: { id: string; parentPageId: string; position: number }[] } {
  const root = rootOf(rows, prefer)
  if (!root) return { root, moves: [] }
  let at = lastPosition(rows, root)
  const moves = topLevel(rows).filter((r) => r.id !== root.id).sort(byOrder).map((r) => ({ id: r.id, parentPageId: root.id, position: at++ }))
  return { root, moves }
}
