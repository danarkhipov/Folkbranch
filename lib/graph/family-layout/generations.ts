// Which row every block stands in.
import type { Graph, Person } from '../../types'

/** People born about a generation apart stand in the same row, as far as the links allow. */
const GENERATION_YEARS = 28

/**
 * The row of every block. dagre knows only the shape of the tree, so a cousin whose line to the family is missing
 * can land a generation off. Here a block with a known birth year is moved down to the row of its time, a parent
 * is never left below a child, and a block without a year is drawn close above whoever it parents.
 */
export function generations(g: Graph, members: Map<string, Set<string>>, blockOf: Map<string, string>, byId: Map<string, Person>, structural: (k: string) => number, hints: Map<string, number>) {
  const rank = generationsByTime(g, members, blockOf, byId, structural)
  if (!hints.size) return rank
  // Someone added where the chart was pressed, and tied to no one yet, stays in the row they were put in.
  const linked = new Set(g.parentChild.flatMap((l) => [l.parentId, l.childId]))
  const last = Math.max(0, ...rank.values())
  for (const [k, m] of members) {
    const hint = [...m].map((id) => hints.get(id)).find((h) => h !== undefined)
    if (hint !== undefined && ![...m].some((id) => linked.has(id))) rank.set(k, Math.max(0, Math.min(last, Math.round(hint))))
  }
  return rank
}

function generationsByTime(g: Graph, members: Map<string, Set<string>>, blockOf: Map<string, string>, byId: Map<string, Person>, structural: (k: string) => number) {
  const rank = new Map<string, number>([...members.keys()].map((k) => [k, structural(k)]))
  const years = new Map<string, number>()
  for (const [k, m] of members) {
    const ys = [...m].map((id) => byId.get(id)?.birthYear).filter((y): y is number => !!y)
    if (ys.length) years.set(k, Math.min(...ys))
  }
  if (!years.size) return rank
  const first = Math.min(...years.values())
  const parents = new Map<string, Set<string>>(), kids = new Map<string, Set<string>>()
  for (const l of g.parentChild) {
    const a = blockOf.get(l.parentId), b = blockOf.get(l.childId)
    if (a === undefined || b === undefined || a === b) continue
    ;(parents.get(b) ?? parents.set(b, new Set()).get(b)!).add(a)
    ;(kids.get(a) ?? kids.set(a, new Set()).get(a)!).add(b)
  }
  const order = [...rank.keys()].sort((a, b) => rank.get(a)! - rank.get(b)!)
  // Down: a block takes the row of its time, never above its parents' next row.
  for (const k of order) {
    const y = years.get(k)
    const floor = Math.max(rank.get(k)!, ...[...(parents.get(k) ?? [])].map((p) => rank.get(p)! + 1))
    rank.set(k, y === undefined ? floor : Math.max(floor, Math.round((y - first) / GENERATION_YEARS)))
  }
  // Up: someone with no known year sits just above their nearest child instead of far above.
  for (const k of order.toReversed()) {
    if (years.has(k) || !kids.get(k)?.size) continue
    rank.set(k, Math.max(rank.get(k)!, Math.min(...[...kids.get(k)!].map((c) => rank.get(c)!)) - 1))
  }
  // Rows nobody stands in are taken out.
  const used = [...new Set(rank.values())].sort((a, b) => a - b)
  const compact = new Map(used.map((r, i) => [r, i]))
  for (const [k, r] of rank) rank.set(k, compact.get(r)!)
  return rank
}
