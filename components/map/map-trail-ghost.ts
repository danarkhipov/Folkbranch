// The ghost canvas: each person's last finished journey, or every one, faint and drawn as one stroke, and the key that
// says when it has to be drawn again.
import { mercator } from '@/lib/map/map-motion'
import { lifeSpan, trackLegs, type Leg, type Track } from '@/lib/map/map-timeline'
import type { View } from './map-canvas'
import { END_PX, GHOST, GHOST_PX, GHOST_YEARS, ghostInk, legBox, legTooFar, onCanvas, pen, WORLD, type TrailState } from './map-trail-pen'

/** Every journey's arrival year, sorted, for the lives drawn in the ghost: built once per family and choice. */
const arrivals = new WeakMap<Track[], { who: string; years: Float64Array }>()
const departures = new WeakMap<Track[], { who: string; years: Float64Array }>()
/** How many journeys of the ghost have finished by a year, by binary search instead of walking every life each frame. */
function finishedBy(tracks: Track[], who: string, apart: (id: string) => boolean, year: number, field: 'arrive' | 'leave' = 'arrive') {
  const cache = field === 'arrive' ? arrivals : departures
  let a = cache.get(tracks)
  if (!a || a.who !== who) {
    const ys: number[] = []
    for (const tr of tracks) if (!apart(tr.personId)) for (const leg of trackLegs(tr)) ys.push(leg[field])
    a = { who, years: Float64Array.from(ys.sort((x, y) => x - y)) }
    cache.set(tracks, a)
  }
  let lo = 0, hi = a.years.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a.years[m] <= year) lo = m + 1; else hi = m }
  return lo
}

/** The year after which each life is gone (its end plus one), sorted: how many lives have ended is part of what the ghost shows. */
const endings = new WeakMap<Track[], { who: string; years: Float64Array }>()
function endedBy(tracks: Track[], who: string, apart: (id: string) => boolean, year: number) {
  let a = endings.get(tracks)
  if (!a || a.who !== who) {
    const ys: number[] = []
    for (const tr of tracks) if (!apart(tr.personId)) { const e = lifeSpan(tr)[1] + 1; if (Number.isFinite(e)) ys.push(e) }
    a = { who, years: Float64Array.from(ys.sort((x, y) => x - y)) }
    endings.set(tracks, a)
  }
  let lo = 0, hi = a.years.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a.years[m] <= year) lo = m + 1; else hi = m }
  return lo
}

export function drawGhost(v: View, st: TrailState) {
  if (st.trails === false) return
  const { ctx } = v, { year } = st
  const { quiet, apart, story } = pen(v, st)
  // The ghost goes into ONE path and is stroked once: a place where many took the same way reads no darker than a
  // lone one, so the family's routes cannot pile up into a black mass. Zoomed in, another region's long line is left
  // out rather than crossing this one. The canvas is redrawn only when a journey finishes, the view changes, or
  // someone is followed.
  ctx.fillStyle = st.ink
  ctx.lineWidth = GHOST_PX
  ctx.globalAlpha = GHOST * quiet
  ctx.beginPath()
  const ends: [number, number][] = []
  let drew = false, count = 0
  for (const tr of st.tracks) {
    if (apart(tr.personId) || story?.has(tr.personId)) continue
    // A person whose life has ended leaves with their lines, so no line runs on to nobody: unless the dead are kept, and
    // then every move they made stays.
    const gone = year >= lifeSpan(tr)[1] + 1
    if (gone && !st.departed) continue
    // Each person's last finished journey, for a generation: where they came from most recently. Or, chosen, every
    // journey so far, the family's routes building up as the years play.
    let last: Leg | null = null
    const done: Leg[] = []
    let under = false
    for (const leg of trackLegs(tr)) { if (leg.leave < year && leg.arrive > year) under = true; if (leg.arrive > year) break; last = leg; done.push(leg) }
    // One line for a traveller: while a journey is under way it is theirs, drawn live, and the one before it is let go.
    if (under && st.routes !== 'all' && !gone) continue
    for (const leg of st.routes === 'all' || gone ? done : last && year - last.arrive <= GHOST_YEARS ? [last] : []) {
      const box = legBox(leg)
      if (!leg.path.wraps && (!onCanvas(box, v) || legTooFar(box, v))) continue
      const { world } = leg.path
      const shifts = leg.path.wraps ? [0, -leg.path.wraps * WORLD] : [0]
      for (const sh of shifts) {
        ctx.moveTo((world[0][0] + sh) * v.scale - v.ox, world[0][1] * v.scale - v.oy)
        for (let i = 1; i < world.length; i++) ctx.lineTo((world[i][0] + sh) * v.scale - v.ox, world[i][1] * v.scale - v.oy)
      }
      // Where it came in, a small dot, so a route whose traveller has gone still ends at a place.
      const end = mercator([leg.to.lat, leg.to.lon])
      for (const sh of shifts) ends.push([(end[0] + sh) * v.scale - v.ox, end[1] * v.scale - v.oy])
      drew = true
      count++
    }
  }
  if (drew) {
    // Hundreds of lines at one ink fill the space between them with grey: the more of them, the quieter they are.
    ctx.globalAlpha = GHOST * quiet * ghostInk(count)
    ctx.stroke()
    // The arrival dots are one fill too: many arrivals at one place stay a dot, not a blot.
    ctx.beginPath()
    for (const [x, y] of ends) { ctx.moveTo(x + END_PX, y); ctx.arc(x, y, END_PX, 0, Math.PI * 2) }
    ctx.fill()
  }
  ctx.globalAlpha = 1
  // In story focus the relatives it names are their own pass, at full ink.
  if (story) drawGhost(v, { ...st, tracks: st.tracks.filter((tr) => story.has(tr.personId)), apart: null })
}

/** What the ghost shows at this moment: when it changes, the ghost is drawn again. */
export function ghostKey(st: TrailState) {
  const focusId = st.focus?.personId, line = st.line ?? null
  const apart = (id: string) => id === focusId || !!line?.ids.has(id)
  const who = `${focusId}|${line?.key}`
  // A journey enters the ghost when it ends and leaves it a generation later: either way the canvas changes.
  return `${st.routes ?? 'recent'}|${st.departed ? 'dead' : ''}|${st.trails === false ? 'off' : 'on'}|${finishedBy(st.tracks, who, apart, st.year)}-${finishedBy(st.tracks, who, apart, st.year - GHOST_YEARS - 1e-9)}-${st.routes === 'all' ? '' : finishedBy(st.tracks, who, apart, st.year - 1e-9, 'leave')}|${endedBy(st.tracks, who, apart, st.year)}|${focusId}|${line?.key}|${st.story ?? ''}|${st.ink}`
}
