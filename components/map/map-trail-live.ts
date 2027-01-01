// The live canvas, drawn every frame: journeys under way and recent ink, the person followed, a line of descent, the
// route under the pointer, and the rings of events.
import { along, easeInOut, mercator } from '@/lib/map/map-motion'
import { lifeSpan, trackLegs, type Position, type Track } from '@/lib/map/map-timeline'
import type { View } from './map-canvas'
import { agePulses, ARROW_MIN_PX, ARROW_PX, DASH, GHOST, headOf, legBox, legTooFar, onCanvas, pen, PULSE_MS, recentInk, RECENT_YEARS, RECENT_ZOOM, THREAD_AHEAD, type Pen, type TrailState } from './map-trail-pen'
import { recent } from './map-trail-recent'
import { drawThread } from './map-trail-thread'

export function drawTrails(v: View, st: TrailState) {
  const { ctx } = v, { year } = st
  const p = pen(v, st)
  const ink = { v, pen: p, year }
  drawUnderWay(v, st, p)
  if (st.focus) drawFollowed(v, st, p, st.focus)
  if (p.line) drawThread(ctx, p, p.line.thread, year)
  // The person under the pointer: their whole route, every journey of the life, in full ink over the grey of the rest.
  if (st.hover && st.hover !== st.focus) {
    ctx.lineWidth = 2.2
    ctx.globalAlpha = 0.95
    for (const leg of trackLegs(st.hover)) ink.pen.stroke(leg, leg.path.world.length, null)
  }
  drawRings(ctx, st, p)
  ctx.globalAlpha = 1
}

/** Everyone but those followed: journeys under way, and the recent ink of those on the screen. */
function drawUnderWay(v: View, st: TrailState, p: Pen) {
  const { ctx } = v, { year } = st
  const { apart, inkOf, stroke } = p
  // At the world view the recent ink of every life would be laid over every other; only the followed keeps it there.
  const recentShown = Math.log2(v.scale) >= RECENT_ZOOM
  // And a trail belongs to its traveller: one whose face is off the screen is passing through, not here. Its ink is
  // left out, so a country view is not covered by the recent years of people who are elsewhere.
  const near = (p: Position | null) => {
    if (!p) return true
    const w = mercator([p.lat, p.lon]), x = w[0] * v.scale - v.ox, y = w[1] * v.scale - v.oy
    return x >= -120 && y >= -120 && x <= v.w + 120 && y <= v.h + 120
  }
  /** Every trail of the recent years to ink this frame, and where its traveller is. */
  const live: { tr: Track; pos: Position | null }[] = []

  for (const tr of st.trails === false ? [] : st.tracks) {
    // Most lives have no journey under way and none in the last years: nothing of theirs to draw live.
    const legs = trackLegs(tr)
    if (!legs.length || legs[0].leave >= year || year - legs[legs.length - 1].arrive > RECENT_YEARS) continue
    if (apart(tr.personId)) continue
    // Nobody is left to draw live ink behind.
    if (year >= lifeSpan(tr)[1] + 1) continue
    const pos = st.positions.get(tr.personId)
    // Journeys under way: their ghost so far, live. Where the recent ink draws the same way (it does for a traveller
    // near the view), the way is drawn once, in that ink, not again underneath it.
    const inked = recentShown && near(pos ?? null)
    ctx.globalAlpha = GHOST * inkOf(tr.personId)
    ctx.lineWidth = 1.2
    for (const leg of trackLegs(tr)) {
      if (leg.leave >= year) break
      if (leg.arrive <= year || inked) continue
      // A journey entirely off the canvas, or of another region at this zoom, is not drawn point by point for nothing.
      if (!leg.path.wraps && (!onCanvas(legBox(leg), v) || legTooFar(legBox(leg), v))) continue
      let n = 0
      while (n < leg.path.world.length && leg.at[n] <= year) n++
      stroke(leg, n, pos?.leg === leg ? headOf(pos) : null)
    }
    if (inked) live.push({ tr, pos: pos ?? null })
  }
  // Recent ink is shared out by how much of it there is: with a crowd on screen each trail is quieter, so the many
  // do not add up to black, while a lone traveller is drawn as dark as before.
  const k = recentInk(live.length)
  for (const { tr, pos } of live) recent({ v, pen: p, year }, tr, pos, k * inkOf(tr.personId))
}

/** The person followed: their whole life as one route in ink, and their recent travel over it. */
function drawFollowed(v: View, st: TrailState, p: Pen, focus: Track) {
  const { ctx } = v
  const { X, Y, stroke, over } = p
  // What is still ahead of the clock is drawn faint and dashed, as a line's thread is: the way is there to read,
  // but the life does not look as if it had already been lived.
  ctx.lineWidth = 1.7
  const legs = trackLegs(focus)
  ctx.globalAlpha = THREAD_AHEAD
  ctx.setLineDash(DASH)
  for (const leg of legs) if (leg.arrive > st.year) stroke(leg, leg.path.world.length, null)
  ctx.setLineDash([])
  ctx.globalAlpha = 0.78
  for (const leg of legs) if (leg.arrive <= st.year) stroke(leg, leg.path.world.length, null)
  // Which way each journey went: one small arrowhead two thirds along it, where the route is long enough to read.
  // A journey there and back gets an arrow each way, so it no longer reads as one trip.
  ctx.lineWidth = 1.6
  ctx.globalAlpha = 0.9
  for (const leg of legs) {
    if (leg.arrive > st.year) continue
    const a = mercator(along(leg.path, 0.6)), b = mercator(along(leg.path, 0.66))
    const dx = (b[0] - a[0]) * v.scale, dy = (b[1] - a[1]) * v.scale, len = Math.hypot(dx, dy)
    const whole = Math.hypot((leg.path.world.at(-1)![0] - leg.path.world[0][0]) * v.scale, (leg.path.world.at(-1)![1] - leg.path.world[0][1]) * v.scale)
    if (!len || whole < ARROW_MIN_PX) continue
    const ux = dx / len, uy = dy / len
    over(leg.path.wraps, () => {
      const x = X(b), y = Y(b)
      ctx.beginPath()
      ctx.moveTo(x - ARROW_PX * (ux + 0.6 * uy), y - ARROW_PX * (uy - 0.6 * ux))
      ctx.lineTo(x, y)
      ctx.lineTo(x - ARROW_PX * (ux - 0.6 * uy), y - ARROW_PX * (uy + 0.6 * ux))
      ctx.stroke()
    })
  }
  recent({ v, pen: p, year: st.year }, focus, st.positions.get(focus.personId) ?? null, 1)
}

/** Events as they happen: a ring that opens and fades. */
function drawRings(ctx: CanvasRenderingContext2D, st: TrailState, { X, Y }: Pen) {
  const now = performance.now()
  agePulses(st.pulses, now)
  ctx.lineWidth = 1.25
  for (const p of st.pulses) {
    const e = easeInOut(Math.min(1, (now - p.t0) / PULSE_MS) * 0.5 + 0.5) * 2 - 1 // ease-out half of the curve
    ctx.globalAlpha = 0.7 * (1 - e)
    ctx.beginPath()
    ctx.arc(X(p.at), Y(p.at), 6 + 16 * e, 0, Math.PI * 2)
    ctx.stroke()
  }
}
