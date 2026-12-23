// How straight the lines of a finished chart are, read off the drawn paths so the same numbers can be taken before and
// after a change to placement or routing. A "jog" is a line that leaves its parents, steps sideways by less than a
// card's width and goes on down: it reads as a wobble, not as a turn to another person.
import { CARD_W, layoutFamily, type Layout } from '../lib/graph/layout'
import type { Graph } from '../lib/types'
import { corners } from './layout-metrics'
import { quality } from './layout-quality'

/** Off by less than this is on the centre. */
const ON = 0.5
const round = (n: number, k = 2) => +n.toFixed(k)

/** A route's vertices (start, bends, end) for any path style: square, rounded (Q) or smooth (C). */
export function vertices(d: string): [number, number][] {
  if (!/C/.test(d)) return corners(d).vertices
  // A smooth path is a chain of vertical runs joined by S-curves: each curve is a step from its start to its end.
  const out: [number, number][] = []
  let last: [number, number] = [0, 0]
  for (const m of d.matchAll(/([MLHVC])([-\d. ]+)/g)) {
    const n = m[2].trim().split(/\s+/).map(Number)
    if (m[1] === 'M') { last = [n[0], n[1]]; out.push(last) }
    else if (m[1] === 'C') { const end: [number, number] = [n[4], n[5]]; const mid = (last[1] + end[1]) / 2; out.push([last[0], mid], [end[0], mid], end); last = end }
    else { last = m[1] === 'L' ? [n[0], n[1]] : m[1] === 'H' ? [n[0], last[1]] : [last[0], n[0]]; out.push(last) }
  }
  return out.filter((p, i) => !i || p[0] !== out[i - 1][0] || p[1] !== out[i - 1][1])
}

/** Horizontal runs that have a vertical run before and after them: the sideways steps of a line. */
function steps(vs: [number, number][]) {
  const out: number[] = []
  for (let i = 1; i + 2 < vs.length; i++) {
    const [a, b] = [vs[i], vs[i + 1]]
    if (a[1] !== b[1]) continue
    const before = vs[i - 1], after = vs[i + 2]
    if (before && after && before[0] === a[0] && after[0] === b[0]) out.push(Math.abs(b[0] - a[0]))
  }
  return out
}

export function shapeMetrics(l: Layout, g: Graph, ms = 0) {
  let groups = 0, centered = 0, singles = 0, singlesCentered = 0, multis = 0, multisCentered = 0
  let groupJogs = 0, legJogs = 0, unionJogs = 0, nearMiss = 0, farOff = 0
  const offsets: number[] = []
  for (const members of Map.groupBy(l.edges, (e) => e.group).values()) {
    const vs = vertices(members[0].shared)
    // The shared path is the trunk down to the bar, then the bar on its own: "...[x, barY] M lo barY H hi".
    const trunk = vs.slice(0, vs.length - 2)
    const trunkX = trunk.at(-1)![0]
    const xs = members.map((e) => l.cards.get(e.childId)!.x)
    const centre = (Math.min(...xs) + Math.max(...xs)) / 2
    const off = Math.abs(centre - trunkX)
    groups++
    offsets.push(off)
    const on = off <= ON
    if (on) centered++
    if (members.length === 1) { singles++; if (on) singlesCentered++ } else { multis++; if (on) multisCentered++ }
    if (!on && off < CARD_W) groupJogs++
    // One of several children almost, but not quite, under the stem: the stem seems to step aside to it.
    else if (members.length > 1) nearMiss += xs.filter((x) => Math.abs(x - trunkX) > ON && Math.abs(x - trunkX) < CARD_W / 2).length
    if (off >= CARD_W) farOff++
    legJogs += steps(trunk).filter((s) => s > ON && s < CARD_W).length
  }
  for (const u of l.unions) unionJogs += steps(vertices(u.path)).filter((s) => s > ON && s < CARD_W).length
  const bends = l.edges.map((e) => {
    const vs = vertices(e.path)
    let n = 0
    for (let i = 1; i + 1 < vs.length; i++) {
      const a = vs[i - 1], b = vs[i], c = vs[i + 1]
      if ((a[0] === b[0]) !== (b[0] === c[0])) n++
    }
    return n
  })
  const q = quality(l, g)
  return {
    people: g.persons.length,
    families: groups,
    /** Lines that step sideways by less than a card: the "jogs" the owner sees. */
    jogs: groupJogs + legJogs + unionJogs + nearMiss,
    groupJogs, legJogs, unionJogs, nearMiss,
    /** Families whose children (their middle) stand exactly under the parents' dot. */
    centeredPct: round((100 * centered) / Math.max(1, groups), 1),
    singleCenteredPct: round((100 * singlesCentered) / Math.max(1, singles), 1),
    multiCenteredPct: round((100 * multisCentered) / Math.max(1, multis), 1),
    /** Families whose children stand a card or more away from under the dot: not a jog, but not straight either. */
    farOff,
    meanOffsetPx: round(offsets.reduce((a, b) => a + b, 0) / Math.max(1, offsets.length), 1),
    bendsPerLink: round(bends.reduce((a, b) => a + b, 0) / Math.max(1, bends.length)),
    maxBends: Math.max(0, ...bends),
    crossings: q.crossings,
    overlaps: q.overlaps,
    throughCards: q.throughCards,
    widthPx: q.width,
    heightPx: q.height,
    layoutMs: Math.round(ms),
  }
}

const EMPTYISH = { persons: [{ id: 'z', sex: 'M', birthYear: null, givenName: 'z', surname: '' }], parentChild: [], unions: [] } as unknown as Graph

/** Lays out and measures; the time is the best of `runs` (each run cold: nothing reused from the run before). */
export function measure(g: Graph, opts: Parameters<typeof layoutFamily>[1] = {}, runs = 1) {
  let best = Infinity, l!: Layout
  for (let i = 0; i < runs; i++) {
    // Another family in between empties the order cache, so every run is cold.
    layoutFamily(EMPTYISH)
    const t = performance.now()
    l = layoutFamily(g, opts)
    best = Math.min(best, performance.now() - t)
  }
  return { layout: l, metrics: shapeMetrics(l, g, best) }
}
