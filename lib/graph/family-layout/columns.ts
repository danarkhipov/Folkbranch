// Where everyone stands along their row: the rows settle between their parents and children, cards placed by hand stay
// put, and the lines are made straight where that costs little (align.ts).
import { align } from '../align'
import { shorten } from '../compact'
import type { ResolvedChartStyle } from '../edge-paths'
import type { Order } from '../layout-types'
import { PRINT_GAP } from '../metrics'
import type { OrderEdge } from '../order'
import { placeInOrder } from './blocks'
import { mean, NODE_SEP, PASS_W, PIN_WEIGHT, PRINT_WIDTH_PRICE, SETTLE_ROUNDS, type Block } from './spacing'

export interface ColumnsInput {
  arranged: Order; print: boolean; pitch: number; pins: Record<string, number>; style: ResolvedChartStyle
  /** Who is a person (a slot can also be a passing line). */
  byId: Map<string, unknown>
  /** How many blocks of partners the family has. */
  blockCount: number
  /** The order kept from the chart before, with one child added. */
  inserted: boolean
  /** The order as dagre gave it, without the compact rows. */
  original: boolean
}

export interface Columns {
  rows: Block[][]; gap: number
  /** Where each person, or passing line, stands relative to the centre of its block. */
  offsetOf: Map<string, number>
  blockFor: Map<string, Block>
  xOf: (slot: string) => number
  edgeTop: (e: OrderEdge) => number
  entering: Map<string, OrderEdge[]>
  leaving: Map<string, OrderEdge[]>
  /** Where each block must stand because someone in it was placed by hand. */
  pinned: Map<Block, { x: number; id: string }>
  /** Moves a row's blocks to where its lines want them, keeping their order. */
  settle: (row: Block[]) => void
}

export function standColumns(input: ColumnsInput): Columns {
  const columns = measure(input)
  stillColumns(input, columns)
  holdPins(input, columns)
  straighten(input, columns)
  return columns
}

function measure({ arranged, print, pitch }: ColumnsInput): Columns {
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
  return { rows, gap, offsetOf, blockFor, xOf, edgeTop, entering, leaving, pinned, settle }
}

/** Alternate up and down until the rows stop moving. What was found is kept with the order, per medium. */
function stillColumns({ arranged, print, original, blockCount }: ColumnsInput, { rows, gap, offsetOf, xOf, edgeTop, entering, leaving, settle }: Columns) {
  const medium = print ? 'paper' : 'screen'
  const stood = arranged.settled[medium]
  if (stood) return void rows.forEach((row, r) => row.forEach((b, i) => { b.x = stood[r][i] }))
  for (const row of rows) settle(row)
  for (let i = 0; i < SETTLE_ROUNDS; i++) {
    for (let r = rows.length - 2; r >= 0; r--) settle(rows[r])
    for (let r = 1; r < rows.length; r++) settle(rows[r])
  }
  if (arranged.compact) shorten(rows, arranged.edges, offsetOf, gap)
  else if (!original && blockCount > 120 && rows.every(row => row.every(b => b.slots.length <= 2 && !b.key.startsWith('pass:') && (entering.get(b.key)?.length ?? 0) <= 1))) {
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

function holdPins({ pins, byId }: ColumnsInput, { rows, offsetOf, blockFor, pinned, settle }: Columns) {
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
}

function straighten(input: ColumnsInput, columns: Columns) {
  const { arranged, print, inserted, style } = input
  const { rows, blockFor, offsetOf, pinned, gap } = columns
  // Reuse the final unpinned screen columns computed by the opening worker.
  const cacheColumns = !print && !inserted && !pinned.size && style.straight !== false
  if (cacheColumns && arranged.aligned) {
    rows.forEach((row, r) => row.forEach((b, i) => { b.x = arranged.aligned![r][i] }))
  } else {
    if (!inserted && style.straight !== false) align(rows, arranged.edges, blockFor, offsetOf, new Set(pinned.keys()), gap, !pinned.size && arranged.compact, print ? PRINT_WIDTH_PRICE : undefined)

    if (!inserted && !pinned.size && style.straight !== false && arranged.compact) balanceCouples(input.pitch, arranged.edges, columns)

    if (cacheColumns) arranged.aligned = rows.map(row => row.map(b => b.x))
  }
}

/** A couple with no other marriages can move over its children without changing their order, within the free space
 * between the blocks beside it. */
function balanceCouples(pitch: number, edges: OrderEdge[], { rows, gap, blockFor, xOf, entering, leaving }: Columns) {
  // A couple joining two sibships can balance their bars by sliding into
  // the available gap. Only move the adjacent ends of disjoint families.
  const families = Map.groupBy(edges, e => e.up.join('|'))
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
