// A line of descent: its side branches quiet, the whole thread faint, and in ink as far as the clock has come.
import type { Thread, ThreadSeg } from '@/lib/map/map-line'
import { mercator, type World } from '@/lib/map/map-motion'
import { BRANCH, DASH, LINK_PX, THREAD_AHEAD, THREAD_INK, THREAD_PX, type Pen } from './map-trail-pen'

/** A segment's points in world pixels, worked out once. */
const worlds = new WeakMap<ThreadSeg, World[]>()
const worldOf = (seg: ThreadSeg) => { let w = worlds.get(seg); if (!w) { w = seg.pts.map(mercator); worlds.set(seg, w) } return w }
/** Which way a segment runs past the 180° meridian, if it does: worked out once, not on every frame. */
const wrapsOf = new WeakMap<ThreadSeg, number>()
const wrapOf = (seg: ThreadSeg) => {
  let w = wrapsOf.get(seg)
  if (w === undefined) { const lons = seg.pts.map((p) => p[1]); w = Math.max(...lons) > 180 ? 1 : Math.min(...lons) < -180 ? -1 : 0; wrapsOf.set(seg, w) }
  return w
}

export function drawThread(ctx: CanvasRenderingContext2D, { X, Y, over }: Pen, th: Thread, year: number) {
/** A piece of the thread up to a year (all of it with Infinity): one stroke, again one world over past ±180°. */
function seg(sg: ThreadSeg, until: number) {
  const w = worldOf(sg), { at } = sg
  if (at[0] > until) return
  let n = 0
  while (n < w.length && at[n] <= until) n++
  // The point between the last one passed and the next, so the thread meets the traveller.
  let head: World | null = null
  if (n < w.length && n > 0) { const f = (until - at[n - 1]) / (at[n] - at[n - 1] || 1); head = [w[n - 1][0] + (w[n][0] - w[n - 1][0]) * f, w[n - 1][1] + (w[n][1] - w[n - 1][1]) * f] }
  if (n < 2 && !head) return
  over(wrapOf(sg), () => {
    ctx.beginPath()
    ctx.moveTo(X(w[0]), Y(w[0]))
    for (let i = 1; i < n; i++) ctx.lineTo(X(w[i]), Y(w[i]))
    if (head) ctx.lineTo(X(head), Y(head))
    ctx.stroke()
  })
}

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalAlpha = BRANCH
  ctx.lineWidth = 1.3
  for (const b of th.branches) for (const sg of b.segs) seg(sg, year)
  const all = th.stretches.flatMap((x) => x.segs)
  for (const [alpha, until] of [[THREAD_AHEAD, Infinity], [THREAD_INK, year]] as const) {
    ctx.globalAlpha = alpha
    for (const sg of all) {
      const dashed = sg.kind === 'link'
      ctx.setLineDash(dashed ? DASH : [])
      ctx.lineWidth = dashed ? LINK_PX : THREAD_PX
      seg(sg, until)
    }
  }
  ctx.setLineDash([])
}
