// The marriage lines: partners side by side, over the people between them, or across generations.
import type { Graph, Union } from '../../types'
import { offsetRoute, routePath, type Pt, type ResolvedChartStyle, type Route } from '../edge-paths'
import type { CardPos, UnionPos } from '../layout-types'
import { AVATAR_CY, AVATAR_R } from '../metrics'
import type { Net } from '../tracks'
import type { Columns } from './columns'
import type { AddNet, Heights, PageRows } from './grid'
import { roomyBox } from './spacing'

export type Bridge = { u: Union; a: string; b: string; l: string; r: string; kind: 'side' | 'over' | 'across'; x: number; net?: Net; gap?: number; hi?: string; lo?: string; dir?: number; side?: number }
const edge = AVATAR_R + 5

/** First the positions along the row: everything horizontal is known before any height is chosen. */
export function bridgesOf(g: Graph, { blockFor, xOf }: Columns, { visual, rankOfPerson, corridor }: PageRows, pitch: number, addNet: AddNet) {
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
  return { bridges, bridgeOfPair }
}

export function unionPositions(bridges: Bridge[], cards: Map<string, CardPos>, junctions: Set<string | undefined>, { netY, bandOf }: Heights, style: ResolvedChartStyle): UnionPos[] {
  const draw = (route: Route) => routePath(route, style)
  /** A marriage line: one path, or two side by side for a double line. */
  const unionPath = (points: Pt[], bands?: Route['bands']) => (style.doubleOffset ? [offsetRoute(points, style.doubleOffset), offsetRoute(points, -style.doubleOffset)].map((p) => draw({ points: p, bands })).join('') : draw({ points, bands }))
  return bridges.map((br): UnionPos => {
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
}
