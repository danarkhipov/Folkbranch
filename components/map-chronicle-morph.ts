// The page's side of the moving fronts: asks the chronicle's worker for each stage-to-stage move and keeps every traced
// step it sends back. Drawing never waits: it takes the nearest step already here, and where none is (the first
// moments of a move, or a browser whose worker cannot start or fails) the caller cross-fades the two stages instead.
import { STEPS, type FlatPolygon, type Loops } from '@/lib/chronicle-morph'
import type { Stage } from '@/lib/chronicle'
import { projectChroniclePolygons } from '@/lib/chronicle-world'
import { activeApiTransport } from '@/lib/api-transport'

interface Move { id: number; a: Stage; b: Stage; failed: boolean; same: boolean; asked: number; still: FlatPolygon[] | null; steps: Map<number, Loops> }
/** What a move looks like at a step: polygons that never move, and the traced edge. */
export interface MorphShape { still: FlatPolygon[]; loops: Loops; q: number }

let moves = new WeakMap<Stage, Map<Stage, Move>>()
const byId = new Map<number, Move>()
const MAX_MOVES = 8
let nextId = 1
/** The worker: null until asked for, false once it cannot be had (then every move cross-fades). */
let worker: Worker | null | false = null
const listeners = new Set<() => void>()
let ready = false
const queue: unknown[] = []
const post = (w: Worker, msg: unknown) => { if (ready) w.postMessage(msg); else queue.push(msg) }

/** Called whenever a new step comes in, so the map can draw again if it shows that move. */
export function onMorph(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (listeners.size) return
    if (worker) worker.terminate()
    worker = null
    ready = false
    queue.length = 0
    byId.clear()
    moves = new WeakMap()
  }
}

/** A stage's polygons in the map's own pixels at zoom 0, outside rings one way round and holes the other. */
const flats = new WeakMap<Stage, FlatPolygon[]>()
export function flatOf(st: Stage): FlatPolygon[] {
  let f = flats.get(st)
  if (!f) {
    const polys = projectChroniclePolygons(st.outline)
    f = polys.map((p) => p.map((r, k) => {
      const flat = r.flat()
      let s = 0
      for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) s += flat[j] * flat[i + 1] - flat[i] * flat[j + 1]
      // So that the two stages' rings together, filled non-zero, cover what either one covers.
      if ((s > 0) !== (k === 0)) {
        const rev: number[] = []
        for (let i = flat.length - 2; i >= 0; i -= 2) rev.push(flat[i], flat[i + 1])
        return rev
      }
      return flat
    }))
    flats.set(st, f)
  }
  return f
}

/** Place a stage on the nearest world copy to the first stage of its move. */
const aligned = new WeakMap<Stage, WeakMap<Stage, FlatPolygon[]>>()
export function flatNear(reference: Stage, stage: Stage): FlatPolygon[] {
  let byStage = aligned.get(reference)
  if (!byStage) aligned.set(reference, (byStage = new WeakMap()))
  const cached = byStage.get(stage)
  if (cached) return cached
  const a = flatOf(reference), b = flatOf(stage)
  const firstX = (polys: FlatPolygon[]) => polys[0]?.[0]?.[0] ?? 0
  const shift = Math.round((firstX(a) - firstX(b)) / 256) * 256
  const result = shift ? b.map((p) => p.map((r) => r.map((n, i) => i % 2 === 0 ? n + shift : n))) : b
  byStage.set(stage, result)
  return result
}

function start(): Worker | false {
  if (worker !== null) return worker
  if (typeof Worker === 'undefined') return (worker = false)
  try {
    worker = activeApiTransport()
      ? new Worker(process.env.NEXT_PUBLIC_DEMO_MAP_CHRONICLE_WORKER_JS ?? '/browser-demo/map-chronicle.worker.js', { type: 'module' })
      : new Worker(new URL('./map-chronicle.worker.ts', import.meta.url), { type: 'module' })
  } catch { return (worker = false) }
  worker.onmessage = ({ data }) => {
    // The worker says when it listens: what was asked before that waits, rather than being lost while it loads.
    if (data.type === 'ready') { const w = worker; ready = true; if (w) for (const msg of queue.splice(0)) w.postMessage(msg); return }
    const m = byId.get(data.id)
    if (!m) return
    if (data.type === 'still') { m.still = data.still; m.same = data.same }
    else if (data.type === 'step') m.steps.set(data.q, { xy: data.xy, starts: data.starts })
    else if (data.type === 'error') m.failed = true
    listeners.forEach((fn) => fn())
  }
  // A worker that cannot start or breaks: every move cross-fades from then on, as it did before fronts moved.
  worker.onerror = fail
  return worker
}
function fail() { if (worker) worker.terminate(); worker = false; queue.length = 0; listeners.forEach((fn) => fn()) }

function moveOf(a: Stage, b: Stage): { m: Move; fresh: boolean } {
  let to = moves.get(a)
  if (!to) moves.set(a, (to = new Map()))
  let m = to.get(b)
  const fresh = !m
  if (!m) {
    if (byId.size >= MAX_MOVES) {
      const oldest = byId.values().next().value as Move
      byId.delete(oldest.id)
      moves.get(oldest.a)?.delete(oldest.b)
      if (worker) post(worker, { type: 'drop', id: oldest.id })
    }
    m = { id: nextId++, a, b, failed: false, same: false, asked: -1, still: null, steps: new Map() }; to.set(b, m)
  } else byId.delete(m.id)
  byId.set(m.id, m)
  return { m, fresh }
}

/**
 * Asks for step q of the move from a to b, first; the geometry goes along the first time, with `others`, the stages of
 * the entry's other zones (where its land ends: lib/chronicle-morph.ts, prepare).
 */
export function wantMorph(a: Stage, b: Stage, q: number, others: Stage[]) {
  const w = start()
  if (!w) return
  const { m, fresh } = moveOf(a, b)
  if (m.failed || m.same || m.asked === q || (m.steps.has(q) && !fresh)) return
  m.asked = q
  post(w, fresh ? { type: 'want', id: m.id, q, a: flatOf(a), b: flatNear(a, b), others: others.map((st) => flatNear(a, st)) } : { type: 'want', id: m.id, q })
}

/** Asks for a move the map will show next, worked out once the one shown now is done. */
export function soonMorph(a: Stage, b: Stage, others: Stage[]) {
  const w = start()
  if (!w) return
  const { m, fresh } = moveOf(a, b)
  if (fresh) post(w, { type: 'soon', id: m.id, a: flatOf(a), b: flatNear(a, b), others: others.map((st) => flatNear(a, st)) })
}

const NONE: Loops = { xy: new Float64Array(), starts: new Uint32Array() }
/** The move at the nearest step already traced, or null: then the caller cross-fades. */
export function morphShape(a: Stage, b: Stage, q: number): MorphShape | null {
  if (!worker) return null
  const m = moves.get(a)?.get(b)
  if (!m || m.failed || !m.still) return null
  // Two stages of one shape: nothing moves, the shape stands as it is.
  if (m.same) return { still: m.still, loops: NONE, q }
  for (let d = 0; d <= STEPS; d++) for (const k of [q - d, q + d]) { const l = m.steps.get(k); if (l) return { still: m.still, loops: l, q: k } }
  return null
}
