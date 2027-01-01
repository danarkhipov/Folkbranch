// Who stands where in each row, chosen to cross least (order.ts does the search). The last order found is kept: laying
// the same family out again, or one worked out in a worker (cache.ts), costs nothing.
import dagre from '@dagrejs/dagre'
import type { Graph, Person } from '../../types'
import { closeGenerations, planarOrder } from '../compact'
import type { Order } from '../layout-types'
import { CARD_H, PITCH } from '../metrics'
import { inversions, orderRows, type OrderEdge } from '../order'
import { chainOrder, passKey } from './blocks'
import { generations } from './generations'
import { mean, NODE_SEP, PASS_W, RANK_SEP, type Block, type Family } from './spacing'

let lastOrder: Order | null = null
/** The order last found or handed in, for cache.ts and family.ts to keep or put back. */
export const keptOrder = () => lastOrder
export function keepOrder(order: Order | null) { lastOrder = order }

/** What arranging the rows reads of a family: its blocks, its families of children, and the generation hints. */
export interface Shape {
  g: Graph; members: Map<string, Set<string>>; blockOf: Map<string, string>; adjacency: Map<string, string[]>; parentsOf: Map<string, string[]>
  byFamily: Map<string, Family>; byId: Map<string, Person>; hints: Map<string, number>
}

export function arrangeRows(shape: Shape, original = false, shared: { graph?: InstanceType<typeof dagre.graphlib.Graph> } = {}): Order {
  const { g, members, blockOf, adjacency, parentsOf, byFamily, byId, hints } = shape
  const key = JSON.stringify([
    [...members].map(([k, m]) => [k, [...m]]),
    g.parentChild.map((l) => [l.parentId, l.childId]),
    g.unions.map((u) => [u.aId, u.bId]),
    g.persons.map((p) => [p.sex, p.birthYear]),
    [...hints], original,
  ])
  if (lastOrder?.key === key) return lastOrder

  const d = shared.graph ?? new dagre.graphlib.Graph().setGraph({ rankdir: 'TB', ranksep: RANK_SEP, nodesep: NODE_SEP }).setDefaultEdgeLabel(() => ({}))
  if (!shared.graph) {
    for (const [k, m] of members) d.setNode(k, { width: m.size * PITCH, height: CARD_H })
    for (const l of g.parentChild) {
      const a = blockOf.get(l.parentId), b = blockOf.get(l.childId)
      if (a !== undefined && b !== undefined && a !== b) d.setEdge(a, b)
    }
    dagre.layout(d)
    shared.graph = d
  }
  const ys = [...new Set([...members.keys()].map((k) => (d.node(k) as { y: number }).y))].sort((a, b) => a - b)
  const rankByY = new Map(ys.map((y, i) => [y, i]))
  const rankOfBlock = generations(g, members, blockOf, byId, (k) => rankByY.get((d.node(k) as { y: number }).y)!, hints)
  const compact = !original && [...members.values()].every(m => m.size <= 3) && d.edges().some(({v,w}) => rankOfBlock.get(w)! - rankOfBlock.get(v)! > 1)
  if (compact) closeGenerations(rankOfBlock, d.edges().map(({v,w}) => [v,w]))
  const rowCount = Math.max(0, ...rankOfBlock.values()) + 1

  const birth = (ids: string[]) => Math.min(9999, ...ids.filter((m) => parentsOf.has(m)).map((m) => byId.get(m)?.birthYear ?? 9999))
  const rows: Block[][] = Array.from({ length: rowCount }, () => [])
  const rankOf = new Map<string, number>()
  for (const [k, m] of members) {
    const n = d.node(k) as { x: number; y: number }
    const rank = rankOfBlock.get(k)!
    let slots = chainOrder([...m], adjacency)
    // The convention, until crossings say otherwise: the man on the left.
    if (slots.length === 2 && (byId.get(slots[0])?.sex === 'F' || byId.get(slots[1])?.sex === 'M')) slots = slots.toReversed()
    rows[rank].push({ key: k, slots, birth: birth(slots), rank, x: n.x, width: m.size * PITCH })
    for (const id of m) rankOf.set(id, rank)
  }

  const edges: OrderEdge[] = []
  const passFrom = new Map<string, string>()
  for (const f of byFamily.values()) {
    const placed = f.parents.filter((p) => rankOf.has(p))
    if (!placed.length) continue
    const nearest = Math.max(...placed.map((p) => rankOf.get(p)!))
    const sources = placed.filter((p) => rankOf.get(p) === nearest)
    const sourceX = mean(sources.map((p) => (d.node(blockOf.get(p)!) as { x: number }).x))
    for (const [rank, kids] of Map.groupBy(f.children.filter((c) => rankOf.has(c)), (c) => rankOf.get(c)!)) {
      if (rank <= nearest) continue // A link that goes up the chart cannot be helped by the order.
      let up = sources
      for (let r = nearest + 1; r < rank; r++) {
        const pass = passKey(f.key, rank, r)
        rows[r].push({ key: pass, slots: [pass], birth: 9999, rank: r, x: sourceX, width: PASS_W })
        passFrom.set(pass, sources[0])
        edges.push({ up, down: pass, rank: r })
        up = [pass]
      }
      for (const c of kids) edges.push({ up, down: c, rank })
    }
  }
  const slotsX = rows.map((row) => row.map((b) => b.x).sort((a, b) => a - b))
  const best = tidiest(shape, rows, edges, passFrom)
  if (compact) planarOrder(best.copy, edges)
  rows.splice(0, rows.length, ...best.copy)
  rows.forEach((row, r) => row.forEach((b, i) => { b.x = slotsX[r][i] ?? b.x }))
  lastOrder = { key, compact, rows: rows.map((row) => row.map(({ key, slots, rank, x, width, birth }) => ({ key, slots, rank, x, width, birth }))), edges, settled: {} }
  return lastOrder
}

/** Each start can end somewhere different; the tidiest of them is kept. */
function tidiest({ g, members, blockOf, byId }: Shape, rows: Block[][], edges: OrderEdge[], passFrom: Map<string, string>) {
  // Start from an order in which every branch is one stretch of its row, walking the family down or up; keep the tidier.
  const attempt = (dir: 'dagre' | 'down' | 'up', pull = 0) => {
    const pre = dir === 'dagre' ? new Map<string, number>() : branchOrder(g, members, blockOf, byId, dir)
    for (const [pass, from] of passFrom) if (dir !== 'dagre') pre.set(pass, (pre.get(blockOf.get(from)!) ?? 1e9) + 0.5)
    const copy = rows.map((row) => row.map((b) => ({ ...b })).sort((a, b) => (pre.get(a.key) ?? 1e9) - (pre.get(b.key) ?? 1e9) || a.x - b.x))
    if (dir !== 'dagre') for (const row of copy) { let i = 0; for (const b of row) { (b as { prior?: number }).prior = i; i += b.slots.length } }
    orderRows(copy, edges, pull)
    return { copy, score: untidiness(g, copy, edges) }
  }
  // A big family gets only the plain starts, to stay quick.
  // Keep only the best candidate. Retaining every full copy multiplies peak memory on large charts.
  let best = attempt('dagre')
  const consider = (candidate: ReturnType<typeof attempt>) => { if (candidate.score < best.score * 0.97) best = candidate }
  consider(attempt('down'))
  consider(attempt('up'))
  if (g.persons.length <= PULL_UP_TO) for (const pull of g.persons.length <= MANY_STARTS_UP_TO ? PULLS : PULLS.slice(0, 1)) {
    consider(attempt('down', pull))
    consider(attempt('up', pull))
  }
  return best
}

/**
 * The order in which a walk meets each block, so that read off one row at a time every branch is one stretch.
 * Walking down from the oldest people (eldest child first) suits a family that spreads out; walking up from the
 * youngest (father's side first) suits one traced back from a person, where the ancestors are the branches.
 */
function branchOrder(g: Graph, members: Map<string, Set<string>>, blockOf: Map<string, string>, byId: Map<string, Person>, dir: 'down' | 'up') {
  const year = (k: string) => Math.min(9999, ...[...members.get(k)!].map((id) => byId.get(id)?.birthYear ?? 9999))
  const kids = new Map<string, Set<string>>(), parents = new Map<string, Set<string>>()
  const sexRank = (id: string) => (byId.get(id)?.sex === 'M' ? 0 : byId.get(id)?.sex === 'F' ? 2 : 1)
  const links = g.parentChild.toSorted((x, y) => sexRank(x.parentId) - sexRank(y.parentId))
  for (const l of links) {
    const a = blockOf.get(l.parentId), b = blockOf.get(l.childId)
    if (a === undefined || b === undefined || a === b) continue
    ;(kids.get(a) ?? kids.set(a, new Set()).get(a)!).add(b)
    ;(parents.get(b) ?? parents.set(b, new Set()).get(b)!).add(a)
  }
  const next = dir === 'down' ? kids : parents
  const order = new Map<string, number>()
  const walk = (start: string) => {
    const stack = [start]
    while (stack.length) {
      const k = stack.pop()!
      if (order.has(k)) continue
      order.set(k, order.size)
      const more = [...(next.get(k) ?? [])].filter((c) => !order.has(c))
      // Going down the eldest is taken first; going up the father's side. The stack takes the last pushed first.
      stack.push(...(dir === 'down' ? more.sort((a, b) => year(b) - year(a) || (a < b ? 1 : -1)) : more.toReversed()))
    }
  }
  const starts = [...members.keys()].filter((k) => !(dir === 'down' ? parents : kids).has(k)).sort((a, b) => (dir === 'down' ? year(a) - year(b) : year(b) - year(a)) || (a < b ? -1 : 1))
  for (const r of starts) walk(r)
  for (const k of members.keys()) walk(k)
  return order
}

/** How much the order a walk through the family gives counts against the crossing search, and up to how many people it is tried. */
const PULLS = [0.3, 0.2, 0.4, 0.5, 0.6]
/** Up to this many people every pull is tried; more get the first only. */
const MANY_STARTS_UP_TO = 250
const PULL_UP_TO = 800

/** Crossings, and strangers standing inside the stretch a branch covers in its row: the lower the tidier. */
function untidiness(g: Graph, rows: { slots: string[] }[][], edges: OrderEdge[]) {
  const at = new Map<string, [number, number]>()
  rows.forEach((row, r) => { let i = 0; for (const b of row) for (const s of b.slots) at.set(s, [r, i++]) })
  let cross = 0
  for (const list of Map.groupBy(edges, (e) => e.rank).values()) {
    cross += inversions(list.map((e) => [mean(e.up.map((s) => at.get(s)![1])), at.get(e.down)![1]]))
  }
  const kids = new Map<string, string[]>(), mates = new Map<string, string[]>()
  for (const l of g.parentChild) kids.set(l.parentId, [...(kids.get(l.parentId) ?? []), l.childId])
  for (const u of g.unions) { mates.set(u.aId, [...(mates.get(u.aId) ?? []), u.bId]); mates.set(u.bId, [...(mates.get(u.bId) ?? []), u.aId]) }
  let strangers = 0
  for (const p of g.persons) {
    if (!at.has(p.id)) continue
    const seen = new Set<string>(), stack = [...(kids.get(p.id) ?? [])]
    while (stack.length) { const x = stack.pop()!; if (seen.has(x)) continue; seen.add(x); stack.push(...(kids.get(x) ?? [])) }
    if (seen.size < 3) continue
    const branch = new Set([p.id, ...(mates.get(p.id) ?? []), ...seen, ...[...seen].flatMap((x) => mates.get(x) ?? [])])
    const span = new Map<number, [number, number, number]>()
    for (const id of branch) { const a = at.get(id); if (!a) continue; const s = span.get(a[0]); span.set(a[0], s ? [Math.min(s[0], a[1]), Math.max(s[1], a[1]), s[2] + 1] : [a[1], a[1], 1]) }
    for (const [lo, hi, n] of span.values()) if (n > 1) strangers += hi - lo + 1 - n
  }
  return cross * 5 + strangers
}
