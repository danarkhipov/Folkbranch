// The last pass of placement: lines made straight where the room allows. After the rows have settled, every couple
// stands near its children, but rarely exactly over them, because a block settles between the side of its parents and
// the side of its children. A line then leaves the parents' dot, steps sideways by a few pixels and goes on: a jog.
// This pass follows priority straightening (as in Brandes and Köpf, 2001, and the priority layout of Sugiyama): each
// family is one alignment, the middle of its children under the middle of its parents, and blocks are moved one at a
// time, or a family's children together, to the shift that makes most alignments exact. A move keeps the order of each
// row and pushes the neighbours along, so the crossings stay the same; a card placed by hand never moves.
import { CARD_W } from './metrics'
import type { OrderEdge } from './order'

export interface AlignBlock { key: string; x: number; width: number; slots: string[] }

/** Off by less than this is on the centre. */
const ON = 0.5
/** A line out of line by less than a card reads as a wobble: much worse than any other cost. */
const JOG_PRICE = 1000
/** Any line that is not straight, however far it goes: a straight line is worth a little width. */
const BENT_PRICE = 20
/** A stranger standing under a family's bar, beside its children: the bar now crosses that stranger's line. */
const STRANGER_PRICE = 60
/** Each pixel the chart grows wider: a straight line is worth some width, not any. On paper width is dearer (see `PRINT_WIDTH_PRICE` in layout.ts). */
export const WIDTH_PRICE = 1
/** A child of several this close to its parents' stem, but not on it, reads as the stem stepping aside: half a card. */
const NEAR = CARD_W / 2
const ROUNDS = 8
/** How many neighbours a move may push along. */
const PUSH = 8

/** What a family's alignment costs, by how far the middle of its children is from under its parents. */
export const price = (o: number) => {
  const a = Math.abs(o)
  return a <= ON ? 0 : a < CARD_W ? JOG_PRICE + a : BENT_PRICE + a / 10
}

/**
 * Moves blocks along their rows so that the children of each family (their middle) stand under the parents' middle,
 * and a couple stands over its children. `rows` are in order and keep it; `pinned` blocks stay where they are.
 */
export function align(rows: AlignBlock[][], edges: OrderEdge[], blockFor: Map<string, AlignBlock>, offsetOf: Map<string, number>, pinned: Set<AlignBlock>, gap: number, compact = false, widthPrice = WIDTH_PRICE) {
  const xOf = (slot: string) => blockFor.get(slot)!.x + offsetOf.get(slot)!
  // One family in one row of children: the same parents (or the same line passing through) above.
  type Fam = { up: string[]; down: string[] }
  const fams: Fam[] = [...Map.groupBy(edges, (e) => `${e.up.join('|')}>${e.rank}`).values()].map((es) => ({ up: es[0].up, down: es.map((e) => e.down) }))
  const indexOf = new Map<AlignBlock, number>()
  const rowOf = new Map<AlignBlock, AlignBlock[]>()
  for (const row of rows) row.forEach((b, i) => { indexOf.set(b, i); rowOf.set(b, row) })
  const offset = (f: Fam) => {
    let lo = Infinity, hi = -Infinity, up = 0
    for (const s of f.down) { const x = xOf(s); if (x < lo) lo = x; if (x > hi) hi = x }
    for (const s of f.up) up += xOf(s)
    return (lo + hi) / 2 - up / f.up.length
  }
  const above = new Map<AlignBlock, Fam[]>(), below = new Map<AlignBlock, Fam[]>()
  const push = (m: Map<AlignBlock, Fam[]>, b: AlignBlock, f: Fam) => { const l = m.get(b); if (!l) m.set(b, [f]); else if (!l.includes(f)) l.push(f) }
  for (const f of fams) {
    for (const s of f.up) push(below, blockFor.get(s)!, f) // the block holds parents of f, its children are below
    for (const s of f.down) push(above, blockFor.get(s)!, f)
  }
  /** Blocks of the children's row between the parents' middle and the nearest child: their lines cross the bar. */
  const strangers = (f: Fam) => {
    const blocks = f.down.map((s) => blockFor.get(s)!)
    const row = rowOf.get(blocks[0])!
    let lo = Infinity, hi = -Infinity, up = 0
    for (const b of blocks) { const i = indexOf.get(b)!; if (i < lo) lo = i; if (i > hi) hi = i }
    for (const s of f.up) up += xOf(s)
    up /= f.up.length
    let n = 0
    for (let i = lo - 1; i >= 0 && row[i].x > up; i--) n++
    for (let i = hi + 1; i < row.length && row[i].x < up; i++) n++
    return n
  }
  /** Children of a family standing almost, but not quite, under its parents: each line a wobble beside the stem. */
  const nearMiss = (f: Fam) => {
    if (f.down.length < 2) return 0
    let up = 0, n = 0
    for (const s of f.up) up += xOf(s)
    up /= f.up.length
    for (const s of f.down) { const d = Math.abs(xOf(s) - up); if (d > ON && d < NEAR) n++ }
    return n
  }
  const famCost = (f: Fam) => {
    const base = price(offset(f)) + STRANGER_PRICE * strangers(f) + JOG_PRICE * nearMiss(f)
    if (!compact) return base
    const x = f.up.reduce((sum,s) => sum+xOf(s),0)/f.up.length
    const xs = f.down.map(xOf)
    return base + (Math.max(x,...xs)-Math.min(x,...xs)) + CARD_W * xs.filter(t => Math.abs(t-x)>ON).length
  }
  /** Every family a block belongs to, as parents or as children. */
  const famsOf = new Map<AlignBlock, Fam[]>()
  for (const b of new Set([...above.keys(), ...below.keys()])) famsOf.set(b, [...new Set([...(above.get(b) ?? []), ...(below.get(b) ?? [])])])
  let left = Infinity, right = -Infinity
  for (const row of rows) if (row.length) { left = Math.min(left, row[0].x - row[0].width / 2); right = Math.max(right, row.at(-1)!.x + row.at(-1)!.width / 2) }
  const costAround = (blocks: AlignBlock[]) => {
    const seen = new Set<Fam>()
    let c = 0
    for (const b of blocks) {
      for (const f of famsOf.get(b) ?? []) if (!seen.has(f)) { seen.add(f); c += famCost(f) }
      c += widthPrice * (Math.max(0, left - (b.x - b.width / 2)) + Math.max(0, b.x + b.width / 2 - right))
    }
    return c
  }

  /** The moves that shift blocks i0..i1 of a row by s, pushing the neighbours on that side as far as needed; null if a pin is in the way. */
  const plan = (row: AlignBlock[], i0: number, i1: number, s: number): [AlignBlock, number][] | null => {
    const moves: [AlignBlock, number][] = []
    for (let i = i0; i <= i1; i++) { if (pinned.has(row[i])) return null; moves.push([row[i], s]) }
    const dir = Math.sign(s)
    let need = Math.abs(s), j = dir > 0 ? i1 : i0
    for (let pushed = 0; need > 0; pushed++) {
      const here = row[j], next = row[j + dir]
      if (!next) break
      const room = (dir > 0 ? next.x - next.width / 2 - (here.x + here.width / 2) : here.x - here.width / 2 - (next.x + next.width / 2)) - gap
      need -= Math.max(0, room)
      if (need <= 1e-9) break
      if (pinned.has(next) || pushed >= PUSH) return null
      moves.push([next, dir * need])
      j += dir
    }
    return moves
  }

  /** One greedy run: every block in turn takes the move that lowers the cost most, until none does. */
  const run = (order: AlignBlock[][]) => {
    for (let round = 0; round < ROUNDS; round++) {
      let moved = false
      for (const row of order) for (let i = 0; i < row.length; i++) {
        const b = row[i]
        if (pinned.has(b)) continue
        if (!(famsOf.get(b) ?? []).some((f) => famCost(f) > 0)) continue
        // The shifts that would make one of its families exact, and what moves with each.
        const tries: [number, number, number][] = []
        for (const f of below.get(b) ?? []) {
          const mine = f.up.filter((s) => blockFor.get(s) === b).length
          tries.push([i, i, (offset(f) * f.up.length) / mine])
        }
        for (const f of above.get(b) ?? []) {
          // The children of a family move together, with whoever stands between them.
          const idx = f.down.map((s) => indexOf.get(blockFor.get(s)!)!)
          tries.push([Math.min(...idx), Math.max(...idx), -offset(f)])
        }
        let best: [AlignBlock, number][] | null = null, bestGain = 1e-6
        for (const [i0, i1, s] of tries) {
          if (Math.abs(s) <= ON / 2) continue
          const moves = plan(row, i0, i1, s)
          if (!moves) continue
          const touched = moves.map(([m]) => m)
          const before = costAround(touched)
          for (const [m, d] of moves) m.x += d
          const gain = before - costAround(touched)
          for (const [m, d] of moves) m.x -= d
          if (gain > bestGain) { best = moves; bestGain = gain }
        }
        if (best) {
          for (const [m, d] of best) { m.x += d; left = Math.min(left, m.x - m.width / 2); right = Math.max(right, m.x + m.width / 2) }
          moved = true
        }
      }
      if (!moved) break
    }
  }

  // A greedy run depends on the order it visits the rows: top down and bottom up are both tried, the cheaper is kept.
  const all = rows.flat()
  const start = all.map((b) => b.x), [left0, right0] = [left, right]
  const total = () => fams.reduce((c, f) => c + famCost(f), 0) + widthPrice * (left0 - left + right - right0)
  let bestXs = start, bestCost = total()
  for (const order of [rows, rows.toReversed()]) {
    all.forEach((b, i) => (b.x = start[i]))
    left = left0; right = right0
    run(order)
    const c = total()
    if (c < bestCost - 1e-6) { bestCost = c; bestXs = all.map((b) => b.x) }
  }
  all.forEach((b, i) => (b.x = bestXs[i]))
}
