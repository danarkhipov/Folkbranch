import type { Layout } from './layout'

type Point = [number, number]
type Stroke = { path: string; reverse: boolean; delay: number; duration: number }
export type Wave = { source: string; arrival: Map<string, number>; strokes: Map<string, Stroke[]> }
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
const pair = (a: string, b: string) => a < b ? a + '|' + b : b + '|' + a

// Layout emits absolute commands. Keep the original curves for painting and sample
// only their length, without forcing the browser to measure hundreds of SVG nodes.
function segments(path: string) {
  let at: Point = [0, 0]
  const parts = []
  for (const [command, op, args] of path.matchAll(/([MLHVQC])([^MLHVQC]*)/g)) {
    const v = args.trim().split(/\s+/).map(Number)
    const end: Point = op === 'H' ? [v[0], at[1]] : op === 'V' ? [at[0], v[0]] : [v.at(-2)!, v.at(-1)!]
    const curve = op === 'Q' || op === 'C'
    let length = distance(at, end)
    if (curve) {
      length = 0
      let prev = at
      for (let i = 1; i <= 16; i++) {
        const t = i / 16, s = 1 - t
        const axis = (k: number) => op === 'Q'
          ? s*s*at[k] + 2*s*t*v[k] + t*t*end[k]
          : s*s*s*at[k] + 3*s*s*t*v[k] + 3*s*t*t*v[k+2] + t*t*t*end[k]
        const p: Point = [axis(0), axis(1)]
        length += distance(prev, p)
        prev = p
      }
    }
    if (op !== 'M' && length) parts.push({ at, end, length, curve, command })
    at = end
  }
  return parts
}

export const junction = (id: string) => 'dot:' + id

export function lineageFlow(layout: Layout, source: string, pairs: ReadonlySet<string>, hover = false): Wave {
  const links = new Map<string, { to: string; length: number }[]>()
  const pieces = new Map<string, { owner: string; path: string; a: string; b: string; length: number }>()
  const connect = (a: string, b: string, length = 0) => {
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!links.has(from)) links.set(from, [])
      links.get(from)!.push({ to, length })
    }
  }
  const add = (owner: string, scope: string, p: Point, q: Point, length: number, command = 'L' + q) => {
    const a = scope + p, b = scope + q
    const path = 'M' + p + command
    if (pieces.has(scope + path)) return
    pieces.set(scope + path, { owner, path, a, b, length })
    connect(a, b, length)
  }
  type Run = { owner: string; end: number; forward: boolean }
  const lines = new Map<string, { scope: string; axis: number; fixed: number; cuts: Map<number, Run | null> }>()
  const route = (owner: string, scope: string, path: string, from: string, to: string, dot?: Point) => {
    const parts = segments(path)
    if (!parts.length) return connect(from, to)
    connect(from, scope + parts[0].at)
    connect(to, scope + parts.at(-1)!.end)
    let nearest = Infinity
    let joint = parts[0].at
    for (const { at, end, curve, length, command } of parts) {
      const axis = at[0] === end[0] ? 1 : 0
      const fixed = at[1 - axis]
      const key = scope + axis + ':' + fixed
      if (curve) add(owner, scope, at, end, length, command)
      else {
        if (!lines.has(key)) lines.set(key, { scope, axis, fixed, cuts: new Map() })
        const { cuts } = lines.get(key)!
        const lo = Math.min(at[axis], end[axis]), hi = Math.max(at[axis], end[axis])
        if ((cuts.get(lo)?.end ?? -Infinity) < hi) cuts.set(lo, { owner, end: hi, forward: at[axis] === lo })
        if (!cuts.has(hi)) cuts.set(hi, null)
      }
      if (!dot) continue
      const p: Point = [...at]
      if (!curve) p[axis] = Math.max(Math.min(at[axis], end[axis]), Math.min(dot[axis], Math.max(at[axis], end[axis])))
      if (distance(p, dot) < nearest) {
        joint = p
        nearest = distance(p, dot)
        if (!curve && !lines.get(key)!.cuts.has(p[axis])) lines.get(key)!.cuts.set(p[axis], null)
      }
    }
    if (dot) connect(junction(owner), scope + joint)
  }

  const dots = new Map<string, string>()
  for (const u of layout.unions) {
    const [a, b] = u.ends
    const key = pair(a.id, b.id)
    if (!pairs.has(key)) continue
    dots.set(key, junction(u.id))
    // Both strokes of a double marriage line start at the same person.
    u.path.split(/(?=M)/).forEach((d, i) => route(u.id, 'u:' + u.id + ':' + i + '/', d, a.id, b.id, [u.x, u.y]))
  }
  for (const e of layout.edges) {
    const parents = e.parentIds.filter(p => pairs.has(pair(p, e.childId)))
    if (!parents.length) continue
    const start = e.parentIds.length === 2 && dots.get(pair(e.parentIds[0], e.parentIds[1]))
    // Two recorded parents need not have a marriage line. In that case
    // the layout puts their shared stem directly between the cards.
    const root = start || 'parents:' + e.familyKey
    if (!start) for (const id of parents) connect(id, root)
    route(e.id, 'f:' + e.familyKey + '/', e.path, root, e.childId)
  }

  // Partition collinear sibling bars at every fork. A crossing of unrelated
  // families is never a junction, even when the coordinates happen to match.
  for (const { scope, axis, fixed, cuts } of lines.values()) {
    const point = (v: number): Point => axis === 0 ? [v, fixed] : [fixed, v]
    const sorted = [...cuts.keys()].sort((a, b) => a - b)
    let run: Run | null = null
    for (let i = 0; i < sorted.length - 1; i++) {
      const x = sorted[i], y = sorted[i + 1]
      const start = cuts.get(x)
      if (start && (!run || start.end > run.end)) run = start
      if (!run || run.end < y) continue
      const [a, b] = run.forward ? [x, y] : [y, x]
      add(run.owner, scope, point(a), point(b), y - x)
    }
  }

  // Relax again when another marriage or a shared ancestor offers a shorter route.
  const arrival = new Map([[source, 0]])
  const queue = [source]
  for (const id of queue) for (const { to, length } of links.get(id) ?? []) {
    const next = arrival.get(id)! + length
    if (next < (arrival.get(to) ?? Infinity)) {
      arrival.set(to, next)
      queue.push(to)
    }
  }
  const strokes = new Map<string, Stroke[]>()
  let farthest = 0
  for (const { owner, path, a, b, length } of pieces.values()) {
    const left = arrival.get(a), right = arrival.get(b)
    if (left === undefined || right === undefined) continue
    const delay = Math.min(left, right)
    farthest = Math.max(farthest, delay + length)
    if (!strokes.has(owner)) strokes.set(owner, [])
    strokes.get(owner)!.push({ path, reverse: right < left, delay, duration: length })
  }
  // Compress the complete wave together so no relative lights up before the connecting line.
  const scale = Math.min(1.6, 1500 / farthest) / (hover ? 3 : 1)
  arrival.forEach((d, id) => arrival.set(id, d * scale))
  for (const list of strokes.values()) for (const s of list) {
    s.delay *= scale
    s.duration *= scale
  }
  return { source, arrival, strokes }
}
