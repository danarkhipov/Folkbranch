// Family layout, following pedigree-chart conventions: partners side by side with the man on the left, a straight line
// between them, children hanging from one shared bar, eldest on the left, and every line made of horizontal and vertical
// segments. dagre only decides the generations and a first order. `order.ts` then chooses who stands where to cross
// least, and `tracks.ts` the heights of the bars; both are named after the methods they use.
import type { Graph } from '../../types'
import { resolveChartStyle, type ChartStyle, type ResolvedChartStyle } from '../edge-paths'
import { displayed, insertChild } from '../insert-child'
import type { CardPos, Layout, Order } from '../layout-types'
import { CAPTION_W, PITCH, PRINT_PITCH } from '../metrics'
import { routeScore } from '../route-score'
import { buildBlocks } from './blocks'
import { standColumns } from './columns'
import { barsByGap, heights, pageRows } from './grid'
import { childLines, groupsOf } from './lines'
import { arrangeRows, keepOrder, type Shape } from './rows'
import { NODE_SEP, PAPER_GAIN, type Family } from './spacing'
import { bridgesOf, unionPositions } from './unions'

export interface LayoutOptions {
  rootsBelow?: boolean
  /** Where people were placed by hand: person id to x. */
  pins?: Record<string, number>
  /** Tighter, for paper. */
  print?: boolean
  /** How the lines are drawn; the default is the app's look. */
  style?: Partial<ChartStyle>
}

/** `rootsBelow` draws the tree as it grows: elders at the bottom, the youngest at the top. */
export function layoutFamily(g: Graph, { rootsBelow = false, pins = {}, print = false, style: chosen }: LayoutOptions = {}, previous?: Layout): Layout {
  const style = resolveChartStyle(chosen)
  if (!g.persons.length) return { cards: new Map(), unions: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 }, style }
  const shape = shapeOf(g, pins)
  const inserted = previous && !print && !Object.keys(pins).length ? insertChild(previous, g, displayed.get(previous)?.compact ? 46 : NODE_SEP) : undefined
  const sharedGraph = {}
  const arranged = inserted ?? arrangeRows(shape, false, sharedGraph)
  const render = (order: Order, original: boolean) => drawChart({ shape, arranged: order, original, inserted: !!inserted, rootsBelow, pins, print, style })
  const candidate = render(arranged, false)
  if (print && !inserted && arranged.compact && !Object.keys(pins).length) {
    // The shorter links of the tighter order can make the chart wider and flatter, and on a sheet a flat chart has small names:
    // the order that goes larger on paper wins, even where it has a crossing or two more.
    arranged.alternative ??= arrangeRows(shape, true, sharedGraph)
    keepOrder(arranged)
    const prior = render(arranged.alternative, true)
    return paperFit(prior.bounds) > paperFit(candidate.bounds) * PAPER_GAIN ? prior : candidate
  }
  if (inserted || !arranged.compact || style.lines === 'smooth' || Object.keys(pins).length) return candidate
  const score = routeScore(candidate)
  if (!score.crossings) return candidate
  if (!arranged.alternative) {
    arranged.alternative = arrangeRows(shape, true, sharedGraph)
    keepOrder(arranged)
  }
  const prior = render(arranged.alternative, true)
  const base = routeScore(prior)
  return score.crossings < base.crossings || (score.crossings === base.crossings && score.cost < base.cost) ? candidate : prior
}

/** The family as the stages read it: blocks of partners, families of children, and the rows people were put in by hand. */
function shapeOf(g: Graph, pins: Record<string, number>): Shape {
  const { members, blockOf, adjacency, parentsOf } = buildBlocks(g)
  const byId = new Map(g.persons.map((p) => [p.id, p]))

  const byFamily = new Map<string, Family>()
  for (const [child, parents] of parentsOf) {
    if (!byId.has(child)) continue
    const key = [...parents].sort().join('|')
    const fam = byFamily.get(key) ?? { key, parents, children: [] }
    fam.children.push(child)
    byFamily.set(key, fam)
  }
  // A person with a pin named "row:<id>" was put in that generation's row by hand.
  const hints = new Map(Object.entries(pins).filter(([k]) => k.startsWith('row:')).map(([k, v]) => [k.slice(4), v]))
  return { g, members, blockOf, adjacency, parentsOf, byFamily, byId, hints }
}

interface Drawing { shape: Shape; arranged: Order; original: boolean; inserted: boolean; rootsBelow: boolean; pins: Record<string, number>; print: boolean; style: ResolvedChartStyle }

/** One chart from one order of the rows. */
function drawChart({ shape, arranged, original, inserted, rootsBelow, pins, print, style }: Drawing): Layout {
  const { g, byId, byFamily, members } = shape
  const pitch = print ? PRINT_PITCH : PITCH
  const columns = standColumns({ arranged, print, pitch, pins, style, byId, blockCount: members.size, inserted, original })
  const rows = pageRows(columns, byId, rootsBelow, print)
  const { netsByGap, addNet } = barsByGap()
  const { bridges, bridgeOfPair } = bridgesOf(g, columns, rows, pitch, addNet)
  const groups = groupsOf(byFamily, bridgeOfPair, columns, rows, rootsBelow, addNet)
  const tall = heights(rows, netsByGap, !!arranged.compact && !print)

  const cards = new Map<string, CardPos>()
  for (const row of columns.rows) for (const b of row) for (const id of b.slots) if (byId.has(id)) {
    const pinId = columns.pinned.get(b)?.id
    cards.set(id, { id, x: columns.xOf(id), y: tall.rowTop[rows.visual(b.rank)], ...(pinId && pinId !== id ? { pinId } : {}) })
  }
  const unions = unionPositions(bridges, cards, new Set(groups.map((group) => group.dot?.u.id)), tall, style)
  const edges = childLines({ g, groups, cards, unions, rootsBelow, style, rows, heights: tall })

  const all = [...cards.values()]
  const minX = Math.min(...all.map((c) => c.x)) - CAPTION_W / 2, maxX = Math.max(...all.map((c) => c.x)) + CAPTION_W / 2
  const minY = Math.min(...all.map((c) => c.y)), maxY = Math.max(...all.map((c) => c.y + rows.heightOf(c.id)))
  const result = { compact: print, cards, unions, edges, bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }, style }
  displayed.set(result, { rows: columns.rows, compact: arranged.compact })
  return result
}

/** How large a chart of these bounds goes on a sheet of the A series, the better of its two turns: a number to compare two charts by. */
const paperFit = (b: { w: number; h: number }) => (b.w && b.h ? Math.max(Math.min(Math.SQRT2 / b.w, 1 / b.h), Math.min(1 / b.w, Math.SQRT2 / b.h)) : 0)
