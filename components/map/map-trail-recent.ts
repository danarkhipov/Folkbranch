// A traveller's last years, thick and dark at them and thinning behind, continuous across journeys: the stretch is cut
// into bands by age and each band is one stroke with round joins, so where two short journeys meet there is no doubled
// ink and no kink.
import type { World } from '@/lib/map/map-motion'
import { trackLegs, type Position, type Track } from '@/lib/map/map-timeline'
import type { View } from './map-canvas'
import { BANDS, HEAD_PX, headOf, legBox, legTooFar, RECENT_YEARS, TAIL_PX, WORLD, type Pen } from './map-trail-pen'

/** The points of a recent trail, kept per track and filled again each frame rather than made anew. */
const recentPts = new WeakMap<Track, World[]>()
const recentAt = new WeakMap<Track, number[]>()

interface Ink { v: View; pen: Pen; year: number }

export function recent({ v, pen, year }: Ink, tr: Track, pos: Position | null, k0: number) {
  const pts = recentPts.get(tr) ?? [], at = recentAt.get(tr) ?? []
  recentPts.set(tr, pts); recentAt.set(tr, at)
  pts.length = 0; at.length = 0
  let wraps = 0
  for (const leg of trackLegs(tr)) {
    if (leg.leave >= year) break
    if (year - leg.arrive > RECENT_YEARS) continue
    // The recent ink of another region does not cut across this view either.
    if (!leg.path.wraps && legTooFar(legBox(leg), v)) continue
    const { world } = leg.path
    wraps ||= leg.path.wraps
    for (let i = 0; i < world.length && leg.at[i] <= year; i++) { pts.push(world[i]); at.push(leg.at[i]) }
    if (pos?.leg === leg) { pts.push(headOf(pos)); at.push(year) }
  }
  pen.over(wraps, () => bands(v.ctx, pen, year, pts, at, k0))
}

function bands(ctx: CanvasRenderingContext2D, { X, Y }: Pen, year: number, pts: World[], at: number[], k0: number) {
  let band = -1, open = false
  const style = (b: number) => {
    const k = ((b + 0.5) / BANDS) ** 2
    ctx.globalAlpha = (0.2 + 0.75 * k) * k0
    ctx.lineWidth = TAIL_PX + (HEAD_PX - TAIL_PX) * k
  }
  ctx.lineCap = 'butt'
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    if (a[0] === b[0] && a[1] === b[1]) continue
    // One journey ran on past the 180° meridian and the next starts back on the world: not a line across it.
    if (Math.abs(a[0] - b[0]) > WORLD / 2) { if (open) ctx.stroke(); open = false; band = -1; continue }
    const age = (year - (at[i - 1] + at[i]) / 2) / RECENT_YEARS
    if (age >= 1) { if (open) ctx.stroke(); open = false; band = -1; continue }
    const nb = Math.min(BANDS - 1, Math.floor((1 - age) * BANDS))
    if (nb !== band || !open) {
      if (open) ctx.stroke()
      band = nb
      style(nb)
      ctx.beginPath()
      ctx.moveTo(X(a), Y(a))
      open = true
    }
    ctx.lineTo(X(b), Y(b))
  }
  // The newest band ends in a round tip at the traveller.
  if (open) { ctx.lineCap = 'round'; ctx.stroke() }
  ctx.lineCap = 'round'
}
