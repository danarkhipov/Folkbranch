// Family layout, following pedigree-chart conventions: partners side by side with the man on
// the left, a straight line between them, children hanging from one shared bar, eldest on the
// left, and every line made of horizontal and vertical segments.
// dagre only decides the generations and a first order. `order.ts` then chooses who stands where
// to cross least, and `tracks.ts` the heights of the bars; both are named after the methods they use.
import { closeGenerations, planarOrder, shorten } from './compact'
import { routeScore } from './route-score'
import { displayed, insertChild } from './insert-child'
import dagre from '@dagrejs/dagre'
import type { Graph, ParentLink, Person, Union } from '../types'
import { AVATAR_CY, AVATAR_R, CARD_H, CAPTION_W, cardHeight, PITCH, PRINT_GAP, PRINT_PITCH, UNDER_CAPTION } from './metrics'
import { inversions, orderRows, type OrderEdge, type OrderNode } from './order'
import { assignTracks, type Net } from './tracks'
import { align } from './align'
import { offsetRoute, resolveChartStyle, routePath, sSpan, type ChartStyle, type Pt, type Route } from './edge-paths'
import type { CardPos, EdgePos, Layout, Order, UnionPos } from './layout-types'
import { boxOf, type Box } from './visible'

export type { CardPos, EdgePos, Layout, LineStyle, Order, UnionPos } from './layout-types'
export { AVATAR_CY, CARD_H, CARD_W, PITCH } from './metrics'
export { DEFAULT_CHART_STYLE, resolveChartStyle, type ChartStyle, type LineKind, type ResolvedChartStyle } from './edge-paths'
const RANK_SEP = 76
const NODE_SEP = 22
/** A line passing through a row takes this little room, and stays clear of captions on both sides. */
const PASS_W = 16
const LANE = 16
/** A card placed by hand stays put: everyone else in its row gives way. */
const PIN_WEIGHT = 1e6
/** How often the rows are swept up and down: a large family needs many sweeps before its far rows stop moving. */
const SETTLE_ROUNDS = 30
/** How far aside one smooth curve may take a line, in the half-heights of its gap: past this it lies almost flat. */
const SWING = 3.5
/** Between a bar and the rows above and below it. */
const GAP_EDGE = 26

/** Past the card's text, however it wraps, and past its plus buttons. */
export const cardBox = (c: CardPos): Box => [c.x - CAPTION_W / 2, c.y - 30, c.x + CAPTION_W / 2, c.y + 272]

interface Block extends OrderNode { rank: number; x: number; width: number }

/** Groups spouses into blocks, refusing a merge that would put a parent and child side by side. */
function buildBlocks(g: Graph) {
  const parentsOf = new Map<string, string[]>()
  for (const l of g.parentChild) parentsOf.set(l.childId, [...(parentsOf.get(l.childId) ?? []), l.parentId])
  const members = new Map<string, Set<string>>(g.persons.map((p) => [p.id, new Set([p.id])]))
  const blockOf = new Map<string, string>(g.persons.map((p) => [p.id, p.id]))
  const adjacency = new Map<string, string[]>()
  for (const u of g.unions) {
    const a = blockOf.get(u.aId), b = blockOf.get(u.bId)
    if (a === undefined || b === undefined) continue
    if (a !== b) {
      const merged = new Set([...members.get(a)!, ...members.get(b)!])
      const related = [...merged].some((m) => (parentsOf.get(m) ?? []).some((p) => merged.has(p)))
      if (related) continue // e.g. marriage across generations: stays a long line
      for (const m of members.get(b)!) blockOf.set(m, a)
      members.set(a, merged)
      members.delete(b)
    }
    adjacency.set(u.aId, [...(adjacency.get(u.aId) ?? []), u.bId])
    adjacency.set(u.bId, [...(adjacency.get(u.bId) ?? []), u.aId])
  }
  return { members, blockOf, adjacency, parentsOf }
}

/** Walks the spouse chain from an end, so partners end up next to each other. */
function chainOrder(ids: string[], adjacency: Map<string, string[]>) {
  const ends = ids.filter((i) => (adjacency.get(i)?.length ?? 0) === 1)
  const out: string[] = []
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    out.push(id)
    ;(adjacency.get(id) ?? []).forEach(walk)
  }
  walk(ends[0] ?? ids[0])
  ids.forEach(walk)
  // A hub with several spouses sits between them: s1, hub, s2.
  const hub = ids.find((i) => (adjacency.get(i)?.length ?? 0) > 1)
  if (hub && ids.length === 3 && out[1] !== hub) {
    const others = out.filter((x) => x !== hub)
    return [others[0], hub, others[1]]
  }
  return out
}

/**
 * The closest positions to `want` that keep the blocks in order and apart: pool adjacent
 * violators. It treats everyone fairly, unlike pushing blocks along in one direction.
 */
function placeInOrder(blocks: Block[], want: number[], gap: number, weight: (b: Block) => number = () => 1) {
  const pools: { sum: number; n: number; offset: number[] }[] = []
  let shift = 0
  blocks.forEach((b, i) => {
    shift += i ? blocks[i - 1].width / 2 + gap + b.width / 2 : 0
    pools.push({ sum: (want[i] - shift) * weight(b), n: weight(b), offset: [shift] })
    while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.n > pools.at(-1)!.sum / pools.at(-1)!.n) {
      const top = pools.pop()!
      const under = pools.at(-1)!
      under.sum += top.sum
      under.n += top.n
      under.offset.push(...top.offset)
    }
  })
  let i = 0
  for (const pool of pools) {
    const base = pool.sum / pool.n
    for (const off of pool.offset) blocks[i++].x = base + off
  }
}

/** A path of right angles with soft corners, from a list of points: the default style. */
export function orthogonal(points: Pt[]) {
  return routePath({ points }, resolveChartStyle())
}

/** A box around points, out to the next hundredth of a pixel: the paths are written to hundredths. */
const roomyBox = (points: Pt[]): Box => {
  const [x1, y1, x2, y2] = boxOf(points)
  return [Math.floor(x1 * 100) / 100, Math.floor(y1 * 100) / 100, Math.ceil(x2 * 100) / 100, Math.ceil(y2 * 100) / 100]
}

const mean = (xs: number[]) => xs.reduce((a, c) => a + c, 0) / xs.length

interface Family { key: string; parents: string[]; children: string[] }

let lastOrder: Order | null = null

/** What the order depends on: the shape of the family, and the cards put in a row by hand. No name, no date, no language. */
export interface OrderInput { persons: Pick<Person, 'id' | 'sex' | 'birthYear'>[]; parentChild: Pick<ParentLink, 'parentId' | 'childId'>[]; unions: Pick<Union, 'aId' | 'bId'>[]; pins: Record<string, number> }
/** The order layoutFamily would find for itself, worked out elsewhere (order.worker.ts) … */
export function findOrder({ pins, ...shape }: OrderInput): Order | null {
  layoutFamily(shape as Graph, { pins })
  return lastOrder
}
/** … and handed to it. Used only while the family laid out is still the one it was found for (its key says so). */
export function adoptOrder(order: Order | null) { if (order) lastOrder = order }

/** A line passing through a row on its way to children further down holds a place in that row. */
function passKey(f: string, childRank: number, rank: number) {
  return `pass:${f}@${childRank}:${rank}`
}

function arrangeRows(g: Graph, members: Map<string, Set<string>>, blockOf: Map<string, string>, adjacency: Map<string, string[]>, parentsOf: Map<string, string[]>, byFamily: Map<string, Family>, byId: Map<string, Person>, hints: Map<string, number>, original = false, shared: { graph?: InstanceType<typeof dagre.graphlib.Graph> } = {}) {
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
  // Start from an order in which every branch is one stretch of its row, walking the family down or up; keep the tidier.
  const slotsX = rows.map((row) => row.map((b) => b.x).sort((a, b) => a - b))
  const attempt = (dir: 'dagre' | 'down' | 'up', pull = 0) => {
    const pre = dir === 'dagre' ? new Map<string, number>() : branchOrder(g, members, blockOf, byId, dir)
    for (const [pass, from] of passFrom) if (dir !== 'dagre') pre.set(pass, (pre.get(blockOf.get(from)!) ?? 1e9) + 0.5)
    const copy = rows.map((row) => row.map((b) => ({ ...b })).sort((a, b) => (pre.get(a.key) ?? 1e9) - (pre.get(b.key) ?? 1e9) || a.x - b.x))
    if (dir !== 'dagre') for (const row of copy) { let i = 0; for (const b of row) { (b as { prior?: number }).prior = i; i += b.slots.length } }
    orderRows(copy, edges, pull)
    return { copy, score: untidiness(g, copy, edges) }
  }
  // Each start can end somewhere different; the tidiest of them is kept. A big family gets only the plain starts, to stay quick.
  // Keep only the best candidate. Retaining every full copy multiplies peak memory on large charts.
  let best = attempt('dagre')
  const consider = (candidate: ReturnType<typeof attempt>) => { if (candidate.score < best.score * 0.97) best = candidate }
  consider(attempt('down'))
  consider(attempt('up'))
  if (g.persons.length <= PULL_UP_TO) for (const pull of g.persons.length <= MANY_STARTS_UP_TO ? PULLS : PULLS.slice(0, 1)) {
    consider(attempt('down', pull))
    consider(attempt('up', pull))
  }
  if (compact) planarOrder(best.copy, edges)
  rows.splice(0, rows.length, ...best.copy)
  rows.forEach((row, r) => row.forEach((b, i) => { b.x = slotsX[r][i] ?? b.x }))
  lastOrder = { key, compact, rows: rows.map((row) => row.map(({ key, slots, rank, x, width, birth }) => ({ key, slots, rank, x, width, birth }))), edges, settled: {} }
  return lastOrder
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

/** People born about a generation apart stand in the same row, as far as the links allow. */
const GENERATION_YEARS = 28

/**
 * The row of every block. dagre knows only the shape of the tree, so a cousin whose line to the family is missing
 * can land a generation off. Here a block with a known birth year is moved down to the row of its time, a parent
 * is never left below a child, and a block without a year is drawn close above whoever it parents.
 */
function generations(g: Graph, members: Map<string, Set<string>>, blockOf: Map<string, string>, byId: Map<string, Person>, structural: (k: string) => number, hints: Map<string, number>) {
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

let lastChart: { g: Graph; rootsBelow: boolean; pins: Record<string, number>; style?: Partial<ChartStyle>; layout: Layout } | null = null
/** The layout of the chart on the screen, the last one kept: the opening works it out in a task of its own, ahead of drawing it. */
export function chartLayout(g: Graph, rootsBelow: boolean, pins: Record<string, number>, style?: Partial<ChartStyle>): Layout {
  if (lastChart?.g !== g || lastChart.rootsBelow !== rootsBelow || lastChart.pins !== pins || lastChart.style !== style) lastChart = { g, rootsBelow, pins, style, layout: layoutFamily(g, { rootsBelow, pins, style }, lastChart && lastChart.rootsBelow === rootsBelow && !Object.keys(lastChart.pins).length ? lastChart.layout : undefined) }
  return lastChart.layout
}

/** `rootsBelow` draws the tree as it grows: elders at the bottom, the youngest at the top. */
export function layoutFamily(g: Graph, { rootsBelow = false, pins = {}, print = false, style: chosen }: { rootsBelow?: boolean; /** Where people were placed by hand: person id to x. */ pins?: Record<string, number>; /** Tighter, for paper. */ print?: boolean; /** How the lines are drawn; the default is the app's look. */ style?: Partial<ChartStyle> } = {}, previous?: Layout): Layout {
  const style = resolveChartStyle(chosen)
  const draw = (route: Route) => routePath(route, style)
  if (!g.persons.length) return { cards: new Map(), unions: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 }, style }
  const { members, blockOf, adjacency, parentsOf } = buildBlocks(g)
  const byId = new Map(g.persons.map((p) => [p.id, p]))

  // Children grouped by their set of parents: one family, one shared bar.
  const linksOf = Map.groupBy(g.parentChild, (l) => l.childId)
  const byFamily = new Map<string, Family>()
  for (const [child, parents] of parentsOf) {
    if (!byId.has(child)) continue
    const key = [...parents].sort().join('|')
    const fam = byFamily.get(key) ?? { key, parents, children: [] }
    fam.children.push(child)
    byFamily.set(key, fam)
  }

  const pitch = print ? PRINT_PITCH : PITCH
  // A person with a pin named "row:<id>" was put in that generation's row by hand.
  const hints = new Map(Object.entries(pins).filter(([k]) => k.startsWith('row:')).map(([k, v]) => [k.slice(4), v]))
  const inserted = previous && !print && !Object.keys(pins).length ? insertChild(previous, g, displayed.get(previous)?.compact ? 46 : NODE_SEP) : undefined
  const sharedGraph = {}
  const arranged = inserted ?? arrangeRows(g, members, blockOf, adjacency, parentsOf, byFamily, byId, hints, false, sharedGraph)
  const render = (arranged: Order, original: boolean): Layout => {
  const gap = print ? PRINT_GAP : arranged.compact ? 46 : NODE_SEP
  const rows: Block[][] = arranged.rows.map((row) => row.map((b) => ({ ...b, width: b.key.startsWith('pass:') ? PASS_W : b.slots.length * pitch })))

  /** Where each person, or passing line, stands relative to the centre of its block. */
  const offsetOf = new Map<string, number>()
  const blockFor = new Map<string, Block>()
  for (const row of rows) for (const b of row) b.slots.forEach((id, i) => {
    offsetOf.set(id, (i + 0.5) * (b.width / b.slots.length) - b.width / 2)
    blockFor.set(id, b)
  })
  const xOf = (slot: string) => blockFor.get(slot)!.x + offsetOf.get(slot)!
  const edgeTop = (e: OrderEdge) => mean(e.up.map(xOf))
  const entering = Map.groupBy(arranged.edges, (e) => blockFor.get(e.down)!.key)
  const leaving = new Map<string, OrderEdge[]>()
  for (const e of arranged.edges) for (const k of new Set(e.up.map((s) => blockFor.get(s)!.key))) leaving.set(k, [...(leaving.get(k) ?? []), e])

  /** Where each block must stand because someone in it was placed by hand. */
  const pinned = new Map<Block, { x: number; id: string }>()

  // Alternate up and down until the rows stop moving.
  const settle = (row: Block[]) => {
    const want = row.map((b) => {
      const targets: number[] = []
      // Both sides count at every step, so a couple stands between its parents and its children, nearer the side with more lines.
      for (const e of leaving.get(b.key) ?? []) for (const s of e.up) if (blockFor.get(s) === b) targets.push(xOf(e.down) - offsetOf.get(s)!)
      for (const e of entering.get(b.key) ?? []) targets.push(edgeTop(e) - offsetOf.get(e.down)!)
      return pinned.get(b)?.x ?? (targets.length ? mean(targets) : b.x)
    })
    placeInOrder(row, want, gap, (b) => (pinned.has(b) ? PIN_WEIGHT : 1))
  }
  const medium = print ? 'paper' : 'screen'
  const stood = arranged.settled[medium]
  if (stood) rows.forEach((row, r) => row.forEach((b, i) => { b.x = stood[r][i] }))
  else {
    for (const row of rows) settle(row)
    for (let i = 0; i < SETTLE_ROUNDS; i++) {
      for (let r = rows.length - 2; r >= 0; r--) settle(rows[r])
      for (let r = 1; r < rows.length; r++) settle(rows[r])
    }
    if (arranged.compact) shorten(rows, arranged.edges, offsetOf, gap)
    else if (!original && members.size > 120 && rows.every(row => row.every(b => b.slots.length <= 2 && !b.key.startsWith('pass:') && (entering.get(b.key)?.length ?? 0) <= 1))) {
      // On large simple trees approximate L1 by iteratively reweighted least squares.
      for (let pass = 0; pass < 10; pass++) for (const row of pass % 2 ? rows : rows.toReversed()) {
        const weights = new Map<Block,number>()
        const want = row.map(b => {
          let sum = 0, weight = 0
          const add = (target: number) => {
            const w = 1 / Math.max(5, Math.abs(target - b.x))
            weight += w; sum += target * w
          }
          for (const e of entering.get(b.key) ?? []) add(edgeTop(e) - offsetOf.get(e.down)!)
          for (const e of leaving.get(b.key) ?? []) add(b.x + xOf(e.down) - edgeTop(e))
          weights.set(b, weight || 1)
          return weight ? sum / weight : b.x
        })
        placeInOrder(row, want, gap, b => weights.get(b)!)
      }
    }
    arranged.settled[medium] = rows.map((row) => row.map((b) => b.x))
  }
  // First where everyone would stand by themselves, so that a card dragged past its neighbours can be seen to be
  // on their other side. Then everyone else adjusts around it.
  for (const [id, x] of Object.entries(pins)) {
    const b = byId.has(id) ? blockFor.get(id) : undefined
    if (b && !pinned.has(b)) pinned.set(b, { x: x - offsetOf.get(id)!, id })
  }
  if (pinned.size) {
    for (const row of rows) if (row.some((b) => pinned.has(b))) row.sort((p, q) => (pinned.get(p)?.x ?? p.x) - (pinned.get(q)?.x ?? q.x))
    for (const row of rows) settle(row)
    for (let i = 0; i < 3; i++) {
      for (let r = rows.length - 2; r >= 0; r--) settle(rows[r])
      for (let r = 1; r < rows.length; r++) settle(rows[r])
    }
  }

  // Reuse the final unpinned screen columns computed by the opening worker.
  const cacheColumns = !print && !inserted && !pinned.size && style.straight !== false
  if (cacheColumns && arranged.aligned) {
    rows.forEach((row, r) => row.forEach((b, i) => { b.x = arranged.aligned![r][i] }))
  } else {
    if (!inserted && style.straight !== false) align(rows, arranged.edges, blockFor, offsetOf, new Set(pinned.keys()), gap, !pinned.size && arranged.compact)

    // A couple with no other marriages can move over its children without
    // changing their order. Clamp to the free space between adjacent blocks.
    if (!inserted && !pinned.size && style.straight !== false && arranged.compact) {
      // A couple joining two sibships can balance their bars by sliding into
      // the available gap. Only move the adjacent ends of disjoint families.
      const families = Map.groupBy(arranged.edges, e => e.up.join('|'))
      for (const row of rows) for (const [i,b] of row.entries()) {
        const links = entering.get(b.key)
        if (b.slots.length !== 2 || links?.length !== 2 || !i || !row[i+1]) continue
        const [a,c] = links.toSorted((p,q) => xOf(p.down)-xOf(q.down))
        const left = families.get(a.up.join('|'))!.map(e => xOf(e.down))
        const right = families.get(c.up.join('|'))!.map(e => xOf(e.down))
        if (Math.max(...left) !== xOf(a.down) || Math.min(...right) !== xOf(c.down)) continue
        const lo = Math.min(...left), hi = Math.max(...right)
        if (Math.max(xOf(a.down)-lo, hi-xOf(c.down)) < 9*pitch) continue
        const min = row[i-1].x + (b.width+row[i-1].width)/2 + gap
        const max = row[i+1].x - (b.width+row[i+1].width)/2 - gap
        // Minimax between the two half-bars and the distances to this couple's own children.
        const kids = (leaving.get(b.key) ?? []).map(e => xOf(e.down))
        const first = Math.min(...kids), last = Math.max(...kids)
        const radius = Math.max((hi-lo-pitch)/4, (hi-pitch/2-first)/3, (last-lo-pitch/2)/3, (last-first)/2)
        const target = Math.max(hi-pitch/2-2*radius, last-radius)
        b.x = Math.max(min, Math.min(max, target))
      }
      for (const row of rows.toReversed()) for (const [i,b] of row.entries()) {
        const kids = leaving.get(b.key)
        if (!kids || b.slots.length !== 2 || kids.some(e => e.up.length !== 2 || e.up.some(s => blockFor.get(s) !== b))) continue
        const xs = kids.map(e => xOf(e.down))
        const lo = Math.min(...xs), hi = Math.max(...xs)
        if (b.x >= lo && b.x <= hi && (entering.has(b.key) || hi-lo <= pitch*6)) continue
        const prev = row[i-1], next = row[i+1]
        const min = prev ? prev.x + (b.width+prev.width)/2 + gap : -Infinity
        const max = next ? next.x - (b.width+next.width)/2 - gap : Infinity
        const target = Math.max(min,Math.min(max,(lo+hi)/2))
        if (target >= lo && target <= hi) b.x = target
      }
    }

    if (cacheColumns) arranged.aligned = rows.map(row => row.map(b => b.x))
  }

  /** The rows as they stand on the page, top first. */
  const lastRank = rows.length - 1
  const visual = (rank: number) => (rootsBelow ? lastRank - rank : rank)
  const rankOfPerson = (id: string) => blockFor.get(id)?.rank
  /** The gap on the parents' side of a row, as the page's rows it lies between: gap v is under page row v. */
  const gapBefore = (rank: number) => (rootsBelow ? visual(rank) : visual(rank) - 1)

  const heightOf = (id: string) => Math.max(CARD_H, cardHeight(byId.get(id), print))
  const rowHeight: number[] = []
  for (const row of rows) rowHeight[visual(row[0]?.rank ?? 0)] = Math.max(CARD_H, ...row.flatMap((b) => b.slots.filter((s) => byId.has(s)).map(heightOf)))

  /** A clear vertical corridor in a row, near x, for a bar that must leave from between other people. */
  const corridor = (rank: number, x: number, lo: number, hi: number) => {
    const row = rows[rank] ?? []
    const blocked = (c: number) => row.some((b) => c > b.x - b.width / 2 - 8 && c < b.x + b.width / 2 + 8)
    if (!blocked(x)) return x
    const options = row.flatMap((b) => [b.x - b.width / 2 - gap / 2, b.x + b.width / 2 + gap / 2]).filter((c) => !blocked(c) && c > lo && c < hi)
    return options.length ? options.reduce((a, c) => (Math.abs(c - x) < Math.abs(a - x) ? c : a)) : x
  }

  // First the positions along the row: everything horizontal is known before any height is chosen.
  type Bridge = { u: Union; a: string; b: string; l: string; r: string; kind: 'side' | 'over' | 'across'; x: number; net?: Net; gap?: number; hi?: string; lo?: string; dir?: number; side?: number }
  const edge = AVATAR_R + 5
  const netsByGap = new Map<number, Net[]>()
  const addNet = (gap: number, above: number[], below: number[]) => {
    const net: Net = { above, below, track: 0 }
    netsByGap.set(gap, [...(netsByGap.get(gap) ?? []), net])
    return net
  }
  const bridges: Bridge[] = g.unions.flatMap((u): Bridge[] => {
    if (!blockFor.has(u.aId) || !blockFor.has(u.bId)) return []
    const [l, r] = xOf(u.aId) < xOf(u.bId) ? [u.aId, u.bId] : [u.bId, u.aId]
    const lx = xOf(l), rx = xOf(r)
    const base = { u, a: u.aId, b: u.bId, l, r }
    if (rankOfPerson(l) === rankOfPerson(r)) {
      if (rx - lx <= pitch + 1) return [{ ...base, kind: 'side', x: (lx + rx) / 2 }]
      return [{ ...base, kind: 'over', x: corridor(rankOfPerson(l)!, (lx + rx) / 2, lx, rx) }]
    }
    // Across generations: leave sideways, go along a gap, come in from the side.
    const [hi, lo] = visual(rankOfPerson(l)!) < visual(rankOfPerson(r)!) ? [l, r] : [r, l]
    const dir = xOf(lo) >= xOf(hi) ? 1 : -1
    const x = xOf(hi) + dir * (pitch / 2)
    const side = xOf(lo) - dir * edge
    const gap = visual(rankOfPerson(hi)!)
    return [{ ...base, kind: 'across', x, hi, lo, dir, side, gap, net: addNet(gap, [x], [side]) }]
  })
  const bridgeOfPair = new Map<string, Bridge>()
  for (const b of bridges) {
    const pair = [b.a, b.b].sort().join('|')
    if (!bridgeOfPair.has(pair)) bridgeOfPair.set(pair, b)
  }

  type Group = { f: Family; rank: number; kids: string[]; dot?: Bridge; sources: string[]; x: number; legs: { gap: number; net?: Net; to: number }[]; bar: Net; lo: number; hi: number; trunkX: number }
  const groups: Group[] = []
  for (const f of [...byFamily.values()]) {
    const ps = f.parents.filter((p) => blockFor.has(p))
    if (!ps.length) continue
    const dot = f.parents.length === 2 ? bridgeOfPair.get([...f.parents].sort().join('|')) : undefined
    const x = dot ? dot.x : mean(ps.map(xOf))
    const nearest = Math.max(...ps.map((p) => rankOfPerson(p)!))
    for (const [rank, kids] of Map.groupBy(f.children.filter((c) => blockFor.has(c)), (c) => rankOfPerson(c)!)) {
      const legs: Group['legs'] = []
      let at = x
      for (let r = nearest + 1; r < rank; r++) {
        const to = xOf(passKey(f.key, rank, r))
        const gap = gapBefore(r)
        legs.push({ gap, to, net: to === at ? undefined : addNet(gap, rootsBelow ? [to] : [at], rootsBelow ? [at] : [to]) })
        at = to
      }
      const xs = kids.map(xOf)
      const gap = gapBefore(rank)
      const bar = addNet(gap, rootsBelow ? xs : [at], rootsBelow ? [at] : xs)
      groups.push({ f, rank, kids, dot, sources: ps, x, legs, bar, lo: Math.min(...xs, at), hi: Math.max(...xs, at), trunkX: at })
    }
  }

  // Now the heights: each gap is as tall as its bars need.
  const tracksOf = new Map<number, number>()
  for (const [gap, nets] of netsByGap) tracksOf.set(gap, assignTracks(nets))
  // At overview zoom faces extend above the card. Leave the extra room above them.
  const clearance = arranged.compact && !print ? 36 : 0
  const gapHeight = (gap: number) => clearance + Math.max(RANK_SEP, 2 * GAP_EDGE + ((tracksOf.get(gap) ?? 1) - 1) * LANE)
  const rowTop: number[] = []
  let y = 0
  for (let v = 0; v <= lastRank; v++) {
    rowTop[v] = y
    y += rowHeight[v] + gapHeight(v)
  }
  const gapTop = (gap: number) => (gap < 0 ? -gapHeight(gap) : rowTop[gap] + rowHeight[gap])
  const netY = (gap: number, net: Net) => gapTop(gap) + (gapHeight(gap) - clearance - ((tracksOf.get(gap) ?? 1) - 1) * LANE) / 2 + net.track * LANE
  /** The height between two rows, clear of every caption: where a smooth line may curve. */
  const bandOf = (gap: number) => [gapTop(gap), gapTop(gap) + gapHeight(gap)] as const
  /** A marriage line: one path, or two side by side for a double line. */
  const unionPath = (points: Pt[], bands?: Route['bands']) => (style.doubleOffset ? [offsetRoute(points, style.doubleOffset), offsetRoute(points, -style.doubleOffset)].map((p) => draw({ points: p, bands })).join('') : draw({ points, bands }))

  const cards = new Map<string, CardPos>()
  for (const row of rows) for (const b of row) for (const id of b.slots) if (byId.has(id)) {
    const pinId = pinned.get(b)?.id
    cards.set(id, { id, x: xOf(id), y: rowTop[visual(b.rank)], ...(pinId && pinId !== id ? { pinId } : {}) })
  }

  const junctions = new Set(groups.map((group) => group.dot?.u.id))
  const unions: UnionPos[] = bridges.map((br) => {
    const l = cards.get(br.l)!, r = cards.get(br.r)!
    const y1 = l.y + AVATAR_CY, y2 = r.y + AVATAR_CY
    const common = { hasChildren: junctions.has(br.u.id), id: br.u.id, union: br.u, x1: l.x, x2: r.x }
    // Centre the slashes on the clear run. A child stem divides it into two runs.
    const mark = (a: number, b: number, y: number): [number, number] => {
      if (!common.hasChildren) return [(a + b) / 2, y]
      const toward = Math.abs(br.x - a) >= Math.abs(br.x - b) ? a : b
      const clearance = Math.min(style.dotR + style.dotRing / 2, Math.abs(toward - br.x) / 2)
      return [(toward + br.x + Math.sign(toward - br.x) * clearance) / 2, y]
    }
    if (br.kind === 'side') return { ...common, ends: [{ id: br.l, x: l.x + edge, y: y1 }, { id: br.r, x: r.x - edge, y: y1 }], endAt: mark(l.x + edge, r.x - edge, y1), x: br.x, y: y1, path: unionPath([[l.x + edge, y1], [r.x - edge, y1]]), box: roomyBox([[l.x, y1], [r.x, y1]]) }
    if (br.kind === 'over') {
      const top = l.y - 14
      const points: [number, number][] = [[l.x, y1 - edge], [l.x, top], [r.x, top], [r.x, y2 - edge]]
      return { ...common, ends: [{ id: br.l, x: l.x, y: y1 - edge }, { id: br.r, x: r.x, y: y2 - edge }], endAt: mark(l.x, r.x, top), x: br.x, y: top, path: unionPath(points), box: roomyBox(points) }
    }
    const hi = cards.get(br.hi!)!, lo = cards.get(br.lo!)!
    const midY = netY(br.gap!, br.net!)
    const points: [number, number][] = [[hi.x + br.dir! * edge, hi.y + AVATAR_CY], [br.x, hi.y + AVATAR_CY], [br.x, midY], [br.side!, midY], [br.side!, lo.y + AVATAR_CY]]
    return { ...common, ends: [{ id: br.hi!, x: hi.x + br.dir! * edge, y: hi.y + AVATAR_CY }, { id: br.lo!, x: br.side!, y: lo.y + AVATAR_CY }], endAt: mark(br.x, br.side!, midY), x: br.x, y: midY, path: unionPath(points, [undefined, undefined, bandOf(br.gap!)]), box: roomyBox(points) }
  })
  const unionById = new Map(unions.map((u) => [u.id, u]))

  /** The card is a portrait over a caption, so a line comes into the portrait from above or under the caption from below. */
  const entryY = (c: CardPos) => (rootsBelow ? c.y + UNDER_CAPTION : c.y + AVATAR_CY - AVATAR_R - 4)
  /** The clickable part of a line stays outside the caption, so a click on a name is a click on the card. */
  const hitEndY = (c: CardPos) => (rootsBelow ? c.y + heightOf(c.id) : entryY(c))

  const edges: EdgePos[] = []
  for (const g2 of groups) {
    const { f, kids, trunkX: x, lo, hi, legs, bar } = g2
    const parentCards = g2.sources.map((p) => cards.get(p)!)
    const start = g2.dot ? unionById.get(g2.dot.u.id)!.y : rootsBelow ? Math.min(...parentCards.map((p) => p.y)) + AVATAR_CY - AVATAR_R - 4 : Math.max(...parentCards.map((p) => p.y)) + UNDER_CAPTION
    const path: Pt[] = [[g2.x, start]]
    /** For a smooth line, the gap each sideways run may curve in, by the index of the point the run starts at. */
    const bands: Route['bands'] = [undefined]
    let at = g2.x
    for (const leg of legs) {
      if (leg.net) {
        const y = netY(leg.gap, leg.net)
        path.push([at, y], [leg.to, y])
        bands.push(bandOf(leg.gap), undefined)
      }
      at = leg.to
    }
    const barGap = gapBefore(g2.rank)
    const barY = netY(barGap, bar)
    const band = bandOf(barGap)
    const down = rootsBelow ? -1 : 1
    const stem = Math.abs(barY - path.at(-1)![1])
    const h = Math.min(sSpan(barY, band), path.length === 1 ? stem : stem / 2, ...kids.map((c) => Math.abs(entryY(cards.get(c)!) - barY)))
    const fork: Pt = [x, barY - down * h]
    // A smooth line has no bar: each child's line curves off the stem, which ends h before the bar's height. That is for one
    // or two children not far off: the curves of many, or a long flat one, run together at the stem and over the portraits
    // beside it, so those share a bar with wide round corners, as wide as the gap between the rows lets them be.
    const smooth = style.lines === 'smooth' && kids.length <= 2 && kids.every((c) => Math.abs(cards.get(c)!.x - x) <= SWING * h)
      && legs.every((leg, i) => !leg.net || Math.abs(leg.to - (i ? legs[i - 1].to : g2.x)) <= SWING * sSpan(netY(leg.gap, leg.net), bandOf(leg.gap)))
    const draw = (route: Route) => routePath(route, style.lines === 'smooth' && !smooth ? { lines: 'rounded', corner: Math.min(3 * style.corner, sSpan(barY, band)) } : style)
    const shared = smooth ? draw({ points: [...path, fork], bands }) : `${draw({ points: [...path, [x, barY]], bands })} M${lo} ${barY}H${hi}`
    const box = roomyBox([...path, [x, barY], [lo, barY], [hi, barY], ...kids.flatMap((c): Pt[] => [[cards.get(c)!.x, entryY(cards.get(c)!)], [cards.get(c)!.x, hitEndY(cards.get(c)!)]])])
    for (const child of kids) {
      const t = cards.get(child)!
      // A child less than a pixel off the stem is on it: the line goes straight, not by a step too small to see.
      const tx = Math.abs(t.x - x) < 1 ? x : t.x
      const links = linksOf.get(child) ?? []
      edges.push({
        id: `${child}:${f.parents.join('+')}`,
        childId: child,
        parentIds: f.parents,
        familyKey: f.key,
        path: draw({ points: [...path, [x, barY], [tx, barY], [tx, entryY(t)]], bands: [...bands, band] }),
        style: links.some((l) => l.kind === 'adopted') ? 'adopted' : links.some((l) => l.kind === 'foster') ? 'foster' : links.some((l) => l.kind === 'step') ? 'step' : links.some((l) => l.certainty === 'assumed') ? 'assumed' : 'solid',
        links,
        box,
        own: smooth ? draw({ points: [fork, [x, barY], [tx, barY], [tx, hitEndY(t)]], bands: [undefined, band] }) : `M${tx} ${barY}V${hitEndY(t)}`,
        tail: hitEndY(t) === entryY(t) ? '' : `M${tx} ${hitEndY(t)}V${entryY(t)}`,
        shared,
        group: `${f.key}@${g2.rank}`,
        childAt: [tx, entryY(t)],
        parentAt: path[0],
        barAt: smooth ? [tx, barY + down * h] : [tx, barY],
        groupAt: smooth ? [x, barY] : [(lo + hi) / 2, barY],
      })
    }
  }

  const all = [...cards.values()]
  const minX = Math.min(...all.map((c) => c.x)) - CAPTION_W / 2, maxX = Math.max(...all.map((c) => c.x)) + CAPTION_W / 2
  const minY = Math.min(...all.map((c) => c.y)), maxY = Math.max(...all.map((c) => c.y + heightOf(c.id)))
  const result = { compact: print, cards, unions, edges, bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }, style }
  displayed.set(result, { rows, compact: arranged.compact })
  return result
  }
  const candidate = render(arranged, false)
  if (inserted || !arranged.compact || style.lines === 'smooth' || Object.keys(pins).length) return candidate
  const score = routeScore(candidate)
  if (!score.crossings) return candidate
  if (!arranged.alternative) {
    arranged.alternative = arrangeRows(g, members, blockOf, adjacency, parentsOf, byFamily, byId, hints, true, sharedGraph)
    lastOrder = arranged
  }
  const prior = render(arranged.alternative, true)
  const base = routeScore(prior)
  return score.crossings < base.crossings || (score.crossings === base.crossings && score.cost < base.cost) ? candidate : prior
}

/** Lays out another family beside the open one (a preview): the order found for the open chart stays at hand. */
export function layoutAside(g: Graph, options: Parameters<typeof layoutFamily>[1]): Layout {
  const kept = lastOrder
  try { return layoutFamily(g, options) } finally { lastOrder = kept }
}
