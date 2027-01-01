// Which people a link for viewing shows, and the rule that only the owner may make it more. Apart from making and opening links
// (share.ts), which needs the server's cryptography: the demo in the browser undoes changes by this same rule.
import { inArray, isNull } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { hiddenByCollapse, peopleInScope, type Scope } from '../graph/select'
import { Family } from '../kinship'
import type { Graph } from '../types'
import { may } from '../access/policy'
import { type Actor, isAgent, OpError } from './core'
import { getGraph } from './people'
import { tell } from './app-config'

export type Link = typeof schema.shareLinks.$inferSelect
export const live = (r: Link | undefined): r is Link => !!r && !r.revokedAt && (!r.expiresAt || r.expiresAt > Date.now())

export const everyone: Actor = { userId: '', name: '', role: 'owner', personId: null }

type Shown = Pick<typeof schema.views.$inferSelect, 'scope' | 'focusId' | 'collapsed'>
export function peopleShown(g: Graph, view: Shown) {
  const family = new Family(g)
  // A branch that has lost the person it starts from (the tree was replaced) is nobody, never everyone.
  const inScope = view.scope === 'all' ? null : view.focusId ? peopleInScope(family, view.scope as Exclude<Scope, 'all'>, view.focusId) : new Set<string>()
  const gone = hiddenByCollapse(family, JSON.parse(view.collapsed) as string[])
  return new Set(g.persons.filter((p) => (!inScope || inScope.has(p.id)) && !gone.has(p.id)).map((p) => p.id))
}

/**
 * A link to a branch shows what its view shows now, so whoever changes that view decides what a stranger with the link sees.
 * Runs a change that may touch views and takes it back when a view behind a working link would show anyone it did not show
 * before. Only the owner in person may do that: an agent never widens who sees something, not even the owner's own.
 * An undo that brings a card back and points the view at it again shows the branch it always showed, so neither the people the
 * view showed a moment ago nor a card that was not there count as more.
 */
export function withoutWidening<T>(actor: Actor, change: () => T): T {
  if (may(actor, 'link.manage') && !isAgent(actor)) return change()
  const db = getDb()
  const l = schema.shareLinks
  const ids = [...new Set(db.select().from(l).where(isNull(l.revokedAt)).all().filter(live).flatMap((r) => r.viewId ?? []))]
  if (!ids.length) return change()
  const read = () => new Map(db.select().from(schema.views).where(inArray(schema.views.id, ids)).all().map((v) => [v.id, v]))
  return db.transaction(() => {
    const before = read()
    const old = getGraph(everyone), known = new Set(old.persons.map((p) => p.id))
    const out = change()
    for (const [id, now] of read()) {
      const was = before.get(id)
      if (was && was.scope === now.scope && was.focusId === now.focusId && was.collapsed === now.collapsed) continue
      const g = getGraph(everyone)
      const seen = was ? new Set([...peopleShown(g, was), ...peopleShown(old, was)]) : new Set<string>()
      if ([...peopleShown(g, now)].some((p) => known.has(p) && !seen.has(p))) throw new OpError(403, tell('A link for viewing uses this view, and it would show more people. Only the owner can change that'))
    }
    return out
  })
}
