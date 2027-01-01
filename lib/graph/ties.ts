// Relationship geometry in chart units (y down). The SVG paths also go straight to canvas and pdf-lib.
import type { TieKind, TieLine } from '../genogram-ties'
import { isPrivate } from '../life'
import type { Person, Tie, TieDirection } from '../types'
import type { CardPos, Layout } from './layout'
import { AVATAR_CY, AVATAR_R, CARD_H, CAPTION_W, CARD_W, cardHeight, PRINT_PITCH } from './metrics'
import { touches, type Box } from './visible'

type Point = { x: number; y: number }
type Cubic = [Point, Point, Point, Point]
type Curve = Cubic[]
export interface TieStroke { d: string; dash?: number[]; width: number }
interface TieInk { strokes: TieStroke[]; fills: string[] }
export interface TiePos extends TieInk {
  id: string; tie: Tie; kind: TieKind; d: string
  mid: Point & { angle: number }
  box: Box
  stub?: { missing: string; at: Point }
}

const add = (a: Point, b: Point, scale = 1): Point => ({ x: a.x + b.x * scale, y: a.y + b.y * scale })
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const len = (a: Point) => Math.hypot(a.x, a.y)
const unit = (a: Point) => { const l = len(a); return l ? { x: a.x / l, y: a.y / l } : { x: 1, y: 0 } }
const polar = (degrees: number) => ({ x: Math.cos(degrees * Math.PI / 180), y: Math.sin(degrees * Math.PI / 180) })
const normal = (a: Point): Point => ({ x: -a.y, y: a.x })
const xy = ({ x, y }: Point) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`
const path = (points: Point[], shut = false) => `M${points.map(xy).join('L')}${shut ? 'Z' : ''}`
const centre = (c: CardPos): Point => ({ x: c.x, y: c.y + AVATAR_CY })
const pairKey = (a: string, b: string) => JSON.stringify(a < b ? [a, b] : [b, a])

// Stubs have no other portrait to face; keep them out of the badge and tool sectors.
const SCREEN_NORMALS = [-137, 125, 55].map(polar)
const PAPER_NORMALS = [-140, -40, 140, 40].map(polar)
export function tieAnchor(card: CardPos, toward: Point, print = false, marked = false) {
  const c = centre(card), right = toward.x > c.x, above = toward.y < c.y
  // On the marked right shoulder, approach from just to the left of the pill, not through it.
  const angle = above ? (right && marked && !print ? -72 : -40) : print ? 40 : 50
  const n = polar(right ? angle : 180 - angle)
  return { ...add(c, n, AVATAR_R + 4), normal: n }
}

function at([a, b, c, d]: Cubic, t: number) {
  const u = 1 - t
  return add(add(add({ x: a.x * u ** 3, y: a.y * u ** 3 }, b, 3 * u * u * t), c, 3 * u * t * t), d, t ** 3)
}
function tangent([a, b, c, d]: Cubic, t: number) {
  const u = 1 - t, ab = sub(b, a)
  return unit(add(add({ x: ab.x * u * u, y: ab.y * u * u }, sub(c, b), 2 * u * t), sub(d, c), t * t))
}

/** Bounded arc-length table: evenly spaced zigzags even when the cubic's speed varies. */
function sampleAt(curve: Curve, t: number) {
  const i = Math.min(curve.length - 1, Math.floor(t * curve.length))
  return [curve[i], t * curve.length - i] as const
}
const pointAt = (curve: Curve, t: number) => at(...sampleAt(curve, t))
const tangentAt = (curve: Curve, t: number) => tangent(...sampleAt(curve, t))

function arc(curve: Curve) {
  const lengths = [0], steps = 64 * curve.length
  let last = curve[0][0]
  for (let i = 1; i <= steps; i++) {
    const p = pointAt(curve, i / steps)
    lengths.push(lengths[i - 1] + len(sub(p, last)))
    last = p
  }
  return { length: lengths[steps], param(distance: number) {
    let lo = 0, hi = steps
    while (hi - lo > 1) { const mid = (hi + lo) >> 1; if (lengths[mid] < distance) lo = mid; else hi = mid }
    return (lo + (distance - lengths[lo]) / (lengths[hi] - lengths[lo] || 1)) / steps
  } }
}

const cubicPath = (curve: Curve) => `M${xy(curve[0][0])}${curve.map(([, b, c, d]) => `C${xy(b)} ${xy(c)} ${xy(d)}`).join('')}`
const straight = (a: Point, b: Point): Cubic => [a, add(a, sub(b, a), 1 / 3), add(a, sub(b, a), 2 / 3), b]

function strokeBuilder(curve: Curve, line: TieLine, direction: TieDirection) {
  const width = line.width ?? 1.6, d = cubicPath(curve)
  const distances = arc(curve), middle = distances.param(distances.length / 2)
  const mid = pointAt(curve, middle), t = tangentAt(curve, middle), n = normal(t)
  const strokes: TieStroke[] = [], fills: string[] = []
  const dash = line.dash === 'dotted' ? [0.5, 4] : line.dash === 'dashed' ? [7, 4] : undefined
  const head = line.head && (direction === 'forward' || line.head === 'both') && line.head
  const gap = line.mid === 'bars2' || line.mid === 'bars-circle'
  const sample = line.rails > 1 || line.zigzag || gap
  for (let i = 0; i < line.rails; i++) {
    if (!sample) { strokes.push({ d, dash, width }); continue }
    // The cap prevents a single tie spanning an enormous tree from producing megabytes of path data.
    const steps = Math.max(1, Math.min(line.zigzag ? 768 : 80, Math.ceil(distances.length / (line.zigzag ? 5 : 4))))
    const offset = (i - (line.rails - 1) / 2) * 6
    const segments: Point[][] = [[]]
    for (let j = 0; j <= steps; j++) {
      const u = distances.param(distances.length * j / steps), p = pointAt(curve, u)
      if (gap && len(sub(p, mid)) < 5) { if (segments.at(-1)?.length) segments.push([]); continue }
      const zig = line.zigzag && j > 0 && j < steps ? (j % 2 ? 4.5 : -4.5) : 0
      segments.at(-1)!.push(add(p, normal(tangentAt(curve, u)), offset + zig))
    }
    const rail = segments.filter((p) => p.length > 1).map((p) => path(p)).join('')
    if (rail) strokes.push({ d: rail, dash, width })
  }

  const local = (x: number, y: number) => add(add(mid, t, x), n, y)
  const bar = (points: [number, number][]) => strokes.push({ d: path(points.map(([x, y]) => local(x, y))), width })
  const shape = (points: [number, number][]) => fills.push(path(points.map(([x, y]) => local(x, y)), true))
  const circle = (r: number, filled: boolean) => {
    const points = Array.from({ length: 16 }, (_, i) => { const p = polar(i * 22.5); return local(r * p.x, r * p.y) })
    const d = path(points, true)
    if (filled) fills.push(d); else strokes.push({ d, width })
  }
  switch (line.mid) {
    case 'bars-circle': circle(7.5, false); bar([[-2.5, -4], [-2.5, 4]]); bar([[2.5, -4], [2.5, 4]]); break
    case 'bars2': bar([[-3, -7], [-3, 7]]); bar([[3, -7], [3, 7]]); break
    case 'bar1': bar([[0, -7], [0, 7]]); break
    case 'cross': bar([[-4.5, -4.5], [4.5, 4.5]]); bar([[-4.5, 4.5], [4.5, -4.5]]); break
    case 'plus': bar([[0, -6], [0, 6]]); bar([[-5, 0], [5, 0]]); break
    case 'dot': circle(3.5, true); break
    case 'diamond': shape([[-5, 0], [0, -5], [5, 0], [0, 5]]); break
    case 'coin': circle(7, false); bar([[-2, 4], [-2, -4], [1, -4], [3, -2], [1, 0], [-3, 0]]); bar([[-3, 2.5], [1, 2.5]]); break
    case 'target': circle(6.5, false); circle(2.5, true); break
    case 'star': shape(Array.from({ length: 10 }, (_, i): [number, number] => { const p = polar(i * 36 - 90), r = i % 2 ? 2.8 : 7; return [p.x * r, p.y * r] })); break
  }
  if (head) {
    const arrow = (start: boolean) => {
      const inset = Math.min(6, distances.length / 5)
      const u = distances.param(start ? inset : distances.length - inset)
      const p = pointAt(curve, u), f = tangentAt(curve, u), w = normal(f)
      const base = add(p, f, start ? 9 : -9)
      const points = [add(base, w, -4.5), p, add(base, w, 4.5)]
      if (head === 'open') strokes.push({ d: path(points), width }); else fills.push(path(points, true))
    }
    arrow(false)
    if (head === 'both') arrow(true)
  }

  const angle = Math.atan2(t.y, t.x) * 180 / Math.PI
  return { d, strokes, fills, mid: { ...mid, angle } }
}

export const TIE_SWATCH_W = 56, TIE_SWATCH_H = 20
/** A 28×10 swatch at half scale; use the same strokes, including direction, as the chart. */
export const tieSwatch = (line: TieLine, direction: TieDirection): TieInk =>
  strokeBuilder([straight({ x: 1, y: TIE_SWATCH_H / 2 }, { x: TIE_SWATCH_W - 1, y: TIE_SWATCH_H / 2 })], line, direction)

/** Exact extrema of the centre curve, then room for the widest rail, head, symbol and its halo. */
function curveBox(curve: Cubic, pad: number): Box {
  const points = [curve[0], curve[3]]
  for (const axis of ['x', 'y'] as const) {
    const [a, b, c, d] = curve.map((p) => p[axis])
    const A = d - 3 * c + 3 * b - a, B = 2 * (c - 2 * b + a), C = b - a
    const D = B * B - 4 * A * C
    const roots = Math.abs(A) < 1e-8 ? [-C / B] : D < 0 ? [] : [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)]
    for (const t of roots) if (t > 0 && t < 1) points.push(at(curve, t))
  }
  return [Math.min(...points.map((p) => p.x)) - pad, Math.min(...points.map((p) => p.y)) - pad, Math.max(...points.map((p) => p.x)) + pad, Math.max(...points.map((p) => p.y)) + pad]
}

function routeBox(curve: Curve, pad: number): Box {
  const boxes = curve.map((c) => curveBox(c, pad))
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))]
}

type Obstacle = { id: string; x: number; box: Box }
const INK_PAD = 6
const lowerBound = <T,>(items: T[], value: number, key: (item: T) => number) => {
  let lo = 0, hi = items.length
  while (lo < hi) { const mid = (lo + hi) >> 1; if (key(items[mid]) < value) lo = mid + 1; else hi = mid }
  return lo
}

function cardObstacles(cards: Layout['cards'], people: ReadonlyMap<string, Person> | undefined, print: boolean) {
  const half = print ? PRINT_PITCH / 2 - 2 : CAPTION_W / 2
  let maxHeight = CARD_H
  const rows = [...Map.groupBy(cards.values(), (c) => c.y)].sort(([a], [b]) => a - b).map(([y, row]) => {
    let bottom = y
    const boxes = row.sort((a, b) => a.x - b.x).map(({ id, x }): Obstacle => {
      const p = people?.get(id)
      // The print caller knows the original record, even when the caption has been anonymised.
      const height = p && !(print && (p.hidden || isPrivate(p))) ? Math.max(CARD_H, cardHeight(p, print)) : CARD_H
      maxHeight = Math.max(maxHeight, height)
      const end = y + height
      bottom = Math.max(bottom, end)
      return { id, x, box: [x - half, y, x + half, end] }
    })
    return { y, bottom, boxes }
  })
  const nearby = (bounds: Box, a: CardPos, b: CardPos) => {
    const boxes: Box[] = []
    for (let i = lowerBound(rows, bounds[1] - maxHeight, (r) => r.y); i < rows.length && rows[i].y <= bounds[3]; i++) {
      const { boxes: row } = rows[i]
      for (let j = lowerBound(row, bounds[0] - half, (c) => c.x); j < row.length && row[j].x <= bounds[2] + half; j++) {
        const { id, box } = row[j]
        // The endpoints own their portrait contacts, but their captions are still obstacles.
        const target: Box = id === a.id || id === b.id ? [box[0], box[1] + AVATAR_CY + AVATAR_R + 7, box[2], box[3]] : box
        if (touches(target, bounds)) boxes.push(target)
      }
    }
    return boxes
  }
  const gapsBetween = (top: number, bottom: number) => {
    const first = lowerBound(rows, top, (r) => r.y), last = lowerBound(rows, bottom, (r) => r.y)
    return (last - first === 1 ? [first] : [first, last - 1]).map((i) => [rows[i].bottom, rows[i + 1].y] as const)
  }
  return { half, gapsBetween, nearby }
}

/** Test the sampled line segment, not just its ends (a long step can cross a whole card). */
export function crosses(a: Point, b: Point, box: Box) {
  let lo = 0, hi = 1
  for (const [axis, i] of [['x', 0], ['y', 1]] as const) {
    const start = box[i] - INK_PAD - a[axis], end = box[i + 2] + INK_PAD - a[axis], delta = b[axis] - a[axis]
    if (!delta) { if (start > 0 || end < 0) return false; continue }
    lo = Math.max(lo, (delta > 0 ? start : end) / delta)
    hi = Math.min(hi, (delta > 0 ? end : start) / delta)
    if (lo > hi) return false
  }
  return true
}

// The structural lines (a union's line, a child's line down from its parents) as straight stretches, so a tie can be
// kept off them. A rounded corner is read as the chord across it: it is eight units wide.
type Seg = readonly [Point, Point]
export function pathSegments(d: string): Seg[] {
  const segs: Seg[] = []
  let cur: Point = { x: 0, y: 0 }
  for (const [, cmd, args] of d.matchAll(/([MLHVQ])([^MLHVQ]*)/g)) {
    const n = args.trim().split(/[\s,]+/).filter(Boolean).map(Number)
    if (cmd === 'M') { cur = { x: n[0], y: n[1] }; continue }
    const next: Point = cmd === 'H' ? { x: n[0], y: cur.y } : cmd === 'V' ? { x: cur.x, y: n[0] } : cmd === 'L' ? { x: n[0], y: n[1] } : { x: n[2], y: n[3] }
    if (len(sub(next, cur)) > 0) segs.push([cur, next])
    cur = next
  }
  return segs
}
const NEAR = 5
/** Whether a line passing here at this heading would lie along the stretch, not just cross it. */
export function alongSegment(p: Point, heading: Point, [a, b]: Seg) {
  const along = sub(b, a), l2 = along.x * along.x + along.y * along.y
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * along.x + (p.y - a.y) * along.y) / l2))
  if (len(sub(p, add(a, along, k))) >= NEAR) return false
  const h = unit(heading), s = unit(along)
  return Math.abs(h.x * s.y - h.y * s.x) < 0.4
}
const CELL = 160
function structureIndex(layout: TieLayout) {
  const cells = new Map<string, Seg[]>()
  const seen = new Set<string>()
  const paths = [...layout.unions.map((u) => u.path), ...(layout.edges ?? []).map((e) => e.path)]
  for (const d of paths) {
    if (seen.has(d)) continue
    seen.add(d)
    for (const seg of pathSegments(d)) {
      const [a, b] = seg
      for (let i = Math.floor((Math.min(a.x, b.x) - NEAR) / CELL); i <= Math.floor((Math.max(a.x, b.x) + NEAR) / CELL); i++) {
        for (let j = Math.floor((Math.min(a.y, b.y) - NEAR) / CELL); j <= Math.floor((Math.max(a.y, b.y) + NEAR) / CELL); j++) {
          const key = `${i},${j}`
          const list = cells.get(key)
          if (list) list.push(seg); else cells.set(key, [seg])
        }
      }
    }
  }
  return (p: Point) => cells.get(`${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`) ?? []
}
type Structure = ReturnType<typeof structureIndex>
type TieLayout = Pick<Layout, 'cards' | 'unions'> & { edges?: Pick<Layout['edges'][number], 'path'>[] }

type Candidate = { curve: Curve; id: number; penalty: number }
function bestRoute(routes: Candidate[], a: CardPos, b: CardPos, obstacles: ReturnType<typeof cardObstacles>, structure: Structure) {
  let best = routes[0], rank = Infinity
  for (const route of routes) {
    const { curve, penalty } = route
    // Fine enough that a curve leaving a portrait along a marriage line, for a few pixels only, is seen.
    const steps = 64 * curve.length
    const points = Array.from({ length: steps + 1 }, (_, i) => pointAt(curve, i / steps))
    const boxes = obstacles.nearby(routeBox(curve, INK_PAD), a, b)
    // Lying along a structural line is worse than anything: the two could not be told apart. Then, a card in the way.
    const along = points.reduce((n, p, i) => i && structure(p).some((seg) => alongSegment(p, sub(p, points[i - 1]), seg)) ? n + 1 : n, 0)
    const cut = boxes.filter((box) => points.some((p, i) => i > 0 && crosses(points[i - 1], p, box))).length
    const length = points.reduce((sum, p, i) => i ? sum + len(sub(p, points[i - 1])) : sum, penalty)
    const score = (along ? 1e9 + along * 1e4 : 0) + cut * 1e6 + length
    if (score < rank) { best = route; rank = score }
    // The routes come in the order of preference: the first one that is clear of everything is the one.
    if (rank < 1e6) break
  }
  return best
}

const TIE_GAP = AVATAR_R + 4
const rotate = (v: Point, degrees: number): Point => { const r = degrees * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return { x: v.x * c - v.y * s, y: v.x * s + v.y * c } }
/**
 * From the edge of one portrait to the edge of the other: a straight line, or, with a bow, one gentle circular arc
 * (positive bows to the side of the first person's right hand, looking at the second). Never an elbow.
 */
function direct(a: CardPos, b: CardPos, bow: number): Curve {
  const ca = centre(a), cb = centre(b), u = unit(sub(cb, ca))
  if (!bow) return [straight(add(ca, u, TIE_GAP), add(cb, u, -TIE_GAP))]
  const chord = Math.max(1, len(sub(cb, ca)) - 2 * TIE_GAP)
  // At its ends a circular arc of this width and rise turns away from the chord by this much.
  const turn = Math.min(75, 4 * Math.atan(Math.abs(bow) / chord) * 180 / Math.PI) * Math.sign(bow)
  const p = add(ca, rotate(u, turn), TIE_GAP), q = add(cb, rotate({ x: -u.x, y: -u.y }, -turn), TIE_GAP)
  const handle = len(sub(q, p)) / 3 * 1.15
  return [[p, add(p, rotate(u, turn), handle), add(q, rotate({ x: -u.x, y: -u.y }, -turn), handle), q]]
}

/** Straight first, then arcs of growing rise to one side and the other; the router takes the first that is clear. */
function routesFor(first: CardPos, last: CardPos, sameRow: boolean, print: boolean, marked: boolean, taken: ReadonlySet<number>): Candidate[] {
  const span = len(sub(centre(last), centre(first)))
  const unit_ = sameRow ? 16 : Math.min(36, Math.max(12, span * 0.06))
  const steps = sameRow ? [0, 1, -1, 2, -2, 3, -3, ...(span > 2 * CARD_W ? [4.5, -4.5, 6, -6] : [])] : [0, 1, -1, 2, -2, 3.5, -3.5, 5, -5]
  const routes: Candidate[] = steps.map((k) => ({ curve: direct(first, last, k * unit_), id: k, penalty: Math.abs(k) * unit_ * 2 + (sameRow && k < 0 ? 6 : 0) }))
  if (!sameRow) {
    // Out of the side of the upper portrait and into the side of the lower one: the way round both captions.
    const p = tieAnchor(first, centre(last), print), q = tieAnchor(last, centre(first), print, marked)
    const lead = Math.min(45, Math.max(12, len(sub(q, p)) * 0.2))
    routes.splice(1, 0, { curve: [[p, add(p, p.normal, lead), add(q, q.normal, lead), q]], id: 100, penalty: 70 })
  }
  const free = routes.filter((r) => !taken.has(r.id))
  return free.length ? free : routes
}

export function layoutTies(layout: TieLayout, ties: readonly Tie[], kinds: ReadonlyMap<string, TieKind>, opts: {
  print?: boolean
  /** A map also supplies card heights and marker presence. A stub must point to a known person. */
  knownPeople?: ReadonlySet<string> | ReadonlyMap<string, Person>
} = {}): TiePos[] {
  if (!ties.length) return []
  const print = opts.print ?? false
  const people = opts.knownPeople && 'get' in opts.knownPeople ? opts.knownPeople : undefined
  const obstacles = cardObstacles(layout.cards, people, print)
  const structure = structureIndex(layout)
  const taken = new Map<string, Set<number>>(), stubs = new Map<string, number>()
  const out: TiePos[] = []
  for (const tie of ties) {
    const kind = kinds.get(tie.kind), a = layout.cards.get(tie.aId), b = layout.cards.get(tie.bId)
    if (!kind || tie.aId === tie.bId || (!a && !b)) continue
    let curve: Curve, stub: TiePos['stub']
    if (a && b) {
      // Lanes are counted from the left one (the upper one, in two rows), so a second tie between the same two bows the other way.
      const key = pairKey(a.id, b.id), used = taken.get(key) ?? new Set<number>()
      taken.set(key, used)
      const sameRow = a.y === b.y
      const [first, last] = (sameRow ? a.x <= b.x : a.y <= b.y) ? [a, b] : [b, a]
      const marked = !!people?.get(last.id)?.markers?.length
      const route = bestRoute(routesFor(first, last, sameRow, print, marked, used), first, last, obstacles, structure)
      used.add(route.id)
      curve = route.curve
      if (first !== a) curve = curve.reverse().map(([p, q, r, s]) => [s, r, q, p])
    } else {
      const shown = (a ?? b)!, missing = a ? tie.bId : tie.aId
      if (opts.knownPeople && !opts.knownPeople.has(missing)) continue
      const i = stubs.get(shown.id) ?? 0
      stubs.set(shown.id, i + 1)
      const n = (opts.print ? PAPER_NORMALS : SCREEN_NORMALS)[i % (opts.print ? 4 : 3)]
      const c = centre(shown), p = add(c, n, AVATAR_R + 4)
      const fan = Math.floor(i / (opts.print ? 4 : 3))
      const q = add(p, polar(Math.atan2(n.y, n.x) * 180 / Math.PI + (fan % 2 ? 1 : -1) * Math.min(32, 12 * Math.ceil(fan / 2))), 56)
      // Keep A→B even on an inward-pointing stub.
      const near = add(p, n, 20), far = add(q, sub(p, q), 1 / 3)
      curve = [a ? [p, near, far, q] : [q, far, near, p]]
      stub = { missing, at: q }
    }
    const ink = strokeBuilder(curve, kind.line, tie.direction)
    const box = routeBox(curve, stub ? 19 : 14 + (kind.line.width ?? 1.6) / 2)
    out.push({ ...ink, id: tie.id, tie, kind, box, stub })
  }
  return out
}

export function tieLegendOf(shown: readonly TiePos[]) {
  const kinds = new Map<string, { kind: TieKind; count: number; direction: TieDirection }>()
  for (const { tie, kind } of shown) {
    const row = kinds.get(kind.id)
    if (row) { row.count++; if (tie.direction === 'forward') row.direction = 'forward' }
    else kinds.set(kind.id, { kind, count: 1, direction: tie.direction })
  }
  return [...kinds.values()].sort((a, b) => a.kind.position - b.kind.position)
}
