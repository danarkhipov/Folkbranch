// What both trail canvases draw with: the measures, the state they read, a journey's box, and the pen.
import type { Thread } from '@/lib/map/map-line'
import { along, mercator, type World } from '@/lib/map/map-motion'
import type { Leg, Position, Track } from '@/lib/map/map-timeline'
import type { View } from './map-canvas'

/** How many years a trail stays in full ink behind its traveller. */
export const RECENT_YEARS = 12
/** Ink of the ghost of older trails, and how thin its line: one pass at this ink, never one per journey. */
export const GHOST = 0.28
export const GHOST_PX = 1
/** How much of its ink the ghost keeps with n lines on screen: a few at full ink, hundreds faint. */
export function ghostInk(n: number) { return Math.min(1, Math.sqrt(40 / Math.max(1, n))) }
/** How long a person's last journey stays in the ghost: about a generation. Earlier ones leave the map at once. */
export const GHOST_YEARS = 30
/** From this zoom on, a journey that spans several screens is traffic of another region, not of this view. */
export const FAR_ZOOM = 5
const FAR_SCREENS = 1.5
/**
 * From this zoom on, the recent ink of everyone is drawn. From the world view it is not: every life's last years
 * laid over each other at that size is the black web, while the one followed keeps their recent ink at every zoom.
 */
export const RECENT_ZOOM = 5
/** How much of its usual ink a recent trail keeps when n of them are on screen: fewer travellers, darker ink. */
export function recentInk(n: number) { return Math.min(1, 2.2 / Math.sqrt(Math.max(1, n))) }
export const HEAD_PX = 2.5, TAIL_PX = 0.35
/** The dot where a finished journey arrived. */
export const END_PX = 1.8
/** The recent stretch is drawn in this many steps of width and ink, each one stroke, so nothing is inked twice. */
export const BANDS = 12
/** The arrowhead on a followed person's journeys, and the shortest journey on screen that gets one. */
export const ARROW_PX = 6, ARROW_MIN_PX = 36
/** While someone is followed, everyone else's ink is this much quieter. */
const QUIET = 0.4
/** How long the ring of an event lasts, in ms. */
export const PULSE_MS = 700

export interface Pulse { at: World; t0: number }
/** A traveller's point on their journey's own way (not put back on the one world), so the line meets the face. */
export const headOf = (pos: Position): World => mercator(pos.leg ? along(pos.leg.path, pos.progress) : [pos.lat, pos.lon])
/** A line of descent followed: its thread, everyone in it, and a key that changes with it (for the ghost cache). */
export interface LineDraw { thread: Thread; ids: Set<string>; key: string }
export interface TrailState { departed?: boolean; tracks: Track[]; year: number; positions: Map<string, Position | null>; pulses: Pulse[]; ink: string; accent?: string; focus: Track | null; line?: LineDraw | null; /** The person under the pointer: their whole route is drawn dark. */ hover?: Track | null; /** Every finished journey, or each person's last one (the default). */ routes?: 'recent' | 'all'; /** The routes layer: off leaves only the person followed, the one pointed at and a line. */ trails?: boolean; /** Story focus: the relatives a story names keep their ink, everyone else is quieter. */ apart?: Set<string> | null; /** The story's key, for the ghost cache. */ story?: string | null }

/** Drops the rings that have faded, in place. Whoever starts a ring's frames ages them, whether trails are drawn or not. */
export function agePulses(pulses: Pulse[], now: number) {
  let n = 0
  for (const p of pulses) if (now - p.t0 < PULSE_MS) pulses[n++] = p
  pulses.length = n
}

/** The thread: ahead of the clock a faint outline, behind it full ink; an assumed link is dashed in both. */
export const THREAD_AHEAD = 0.2, THREAD_INK = 0.9, THREAD_PX = 2.4, LINK_PX = 1.6, DASH = [5, 5]
/** What a bearer did after handing over, quieter than the thread but plainly theirs. */
export const BRANCH = 0.42

/** World width at zoom 0, for drawing a journey over the 180° meridian once more, one world over. */
export const WORLD = 256

/** A journey's own box in world pixels, worked out once, so one off the canvas is skipped before any point is drawn. */
const boxes = new WeakMap<Leg, [number, number, number, number]>()
export function legBox(leg: Leg): [number, number, number, number] {
  let b = boxes.get(leg)
  if (!b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const w of leg.path.world) { if (w[0] < x0) x0 = w[0]; if (w[0] > x1) x1 = w[0]; if (w[1] < y0) y0 = w[1]; if (w[1] > y1) y1 = w[1] }
    b = [x0, y0, x1, y1]
    boxes.set(leg, b)
  }
  return b
}
/** Whether a journey's world box meets what the canvas covers. A journey over ±180° is always drawn, on both worlds. */
export function onCanvas(b: [number, number, number, number], v: View) {
  const x0 = v.ox / v.scale, x1 = (v.ox + v.w) / v.scale, y0 = v.oy / v.scale, y1 = (v.oy + v.h) / v.scale
  return b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1
}

/**
 * Whether a journey is foreign traffic at this zoom: from this far in, a line longer than several screens belongs to
 * another region and only cuts across the view. The world view keeps it (there everything is one view).
 */
export function legTooFar(b: [number, number, number, number], v: Pick<View, 'scale' | 'w' | 'h'>) {
  if (Math.log2(v.scale) < FAR_ZOOM) return false
  return (b[2] - b[0]) * v.scale > FAR_SCREENS * v.w || (b[3] - b[1]) * v.scale > FAR_SCREENS * v.h
}

/** What both trail canvases draw with: world to screen, whose trails are apart, and a journey as one stroke. */
export function pen({ ctx, scale: s, ox, oy, dpr }: View, st: TrailState) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.strokeStyle = st.ink
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  let shift = 0
  const X = (w: World) => (w[0] + shift) * s - ox, Y = (w: World) => w[1] * s - oy
  const focusId = st.focus?.personId
  const line = st.line ?? null
  const story = st.apart ?? null
  const quiet = focusId || line || story ? QUIET : 1
  /** Whose trails are drawn some other way: the person followed, or everyone in the line. */
  const apart = (id: string) => id === focusId || !!line?.ids.has(id)
  /** How much of its ink a trail keeps: the relatives a story names keep all of it, as before anyone was picked. */
  const inkOf = (id: string) => (story?.has(id) ? 1 : quiet)
  /** A journey's way, as one stroke; again one world over when it runs past the 180° meridian. */
  const stroke = (leg: Leg, n: number, head: World | null) => {
    for (const sh of leg.path.wraps ? [0, -leg.path.wraps * WORLD] : [0]) {
      shift = sh
      const { world } = leg.path
      ctx.beginPath()
      ctx.moveTo(X(world[0]), Y(world[0]))
      for (let i = 1; i < n; i++) ctx.lineTo(X(world[i]), Y(world[i]))
      if (head) ctx.lineTo(X(head), Y(head))
      ctx.stroke()
    }
    shift = 0
  }
  /** Draws one world over for what runs past the 180° meridian, then back. */
  const over = (wraps: number, fn: () => void) => { for (const sh of wraps ? [0, -wraps * WORLD] : [0]) { shift = sh; fn() } shift = 0 }
  return { X, Y, line, quiet, apart, inkOf, story, stroke, over }
}
export type Pen = ReturnType<typeof pen>
