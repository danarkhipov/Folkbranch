'use client'
// The clock drives the map: each change of the moment moves what moves, rings what happens, and draws again only what
// changed; at rest the address keeps the moment. At speed over the whole family the camera holds one view of every route.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { mercator } from '@/lib/map/map-motion'
import { msAt, yearAtMs, type Schedule } from '@/lib/map/map-pacing'
import type { useStoryClock } from './map-clock'
import type { usePlacer } from './map-positions'
import { agePulses, ghostKey } from './map-trails'
import { writeYear, type Engine, type MapState } from './map-view-support'
import type { useChronicleLayer } from './use-map-chronicle-layer'

/** How far ahead the camera looks while playing, in ms of what the screen will show. */
const LOOKAHEAD_MS = 4000
/** How often, while playing, the camera asks whether it should move. */
const CAMERA_EVERY_MS = 250
/**
 * How much of a year the recent trails move on while nobody travels. A band of the recent ink changes only when a
 * stretch of it ages past a band (a whole year of the twelve), so a sixth of a year is finer than it can show and a
 * quiet play need not draw the live canvas on every frame.
 */
const TRAIL_STEP = 1 / 6
/** While a ring of an event lives, the live trails are drawn for it at most this often: a ring opens over 700 ms. */
const RING_FRAME_MS = 40
/** The chronicle's shapes are drawn again at most this often while a front moves or an entry fades. */
const CHRONICLE_FRAME_MS = 33
/**
 * The live trails are drawn at most this often while they change: two screens a frame apart look the same, and a
 * trail 30 ms behind its traveller cannot be seen, while every frame of a big play redraws hundreds of journeys.
 */
const TRAIL_FRAME_MS = 30
/** From this speed on, a play of the whole family holds one still view of all its routes, so the pattern builds. */
const SWEEP_SPEED = 4

export interface PlaybackInput {
  ready: boolean
  clock: ReturnType<typeof useStoryClock>
  pacing: Schedule
  engine: RefObject<Engine | null>
  state: RefObject<MapState>
  chronicle: ReturnType<typeof useChronicleLayer>
  place: ReturnType<typeof usePlacer>['place']
  relayout: RefObject<() => void>
  keepInView: (y: number, ahead: number) => [number, number][]
  followRef: RefObject<[number, number][] | null>
  followPoints: [number, number][] | null
  allPoints: [number, number][]
  /** Where a line's play stops: its end. */
  lineEndRef: RefObject<number | null>
  pause: RefObject<() => void>
}

export function useMapPlayback({ ready, clock, pacing, engine: engineRef, state: stateRef, chronicle, place, relayout: relayoutRef, keepInView, followRef, followPoints, allPoints, lineEndRef, pause }: PlaybackInput) {
  const { chronRef, chronicleShownRef, lookRef, redrawChronicleRef } = chronicle
  const sweepingRef = useRef(false)
  const allPointsRef = useRef(allPoints)
  useLayoutEffect(() => { allPointsRef.current = allPoints })
  // Each change of the moment: move what moves, mark what happens, lay out again only when the picture changed.
  const lastCamera = useRef(0)
  /** What the ghost canvas shows now, so a frame draws it again only when it changed. */
  const ghostShown = useRef('')
  const playing = useRef(false)
  useLayoutEffect(() => { playing.current = clock.playing })
  const speed = useRef(clock.speed)
  useLayoutEffect(() => { speed.current = clock.speed })
  useEffect(() => {
    if (!ready) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let pulsing = 0
    // Rings are drawn with the trails, so they live only where trails are drawn, and every frame ages them first.
    const pulseLoop = () => {
      agePulses(stateRef.current.pulses, performance.now())
      if (stateRef.current.show !== 'events') engineRef.current?.live.redraw()
      pulsing = stateRef.current.pulses.length && stateRef.current.show !== 'events' ? requestAnimationFrame(pulseLoop) : 0
    }
    // The step of the year the live trails were last drawn at, for TRAIL_STEP, and when, for RING_FRAME_MS.
    let trailStep = NaN
    let trailAt = 0
    // The chronicle is drawn again only when what it shows has changed (an entry, a front's blend, a fade), and at most
    // every CHRONICLE_FRAME_MS; a change inside that time is drawn when it is up.
    let chronicleAt = 0, chronicleWait = 0
    const chronicleFrame = () => {
      const c = chronRef.current, now = lookRef.current?.(c, c.year)
      if (now === undefined || now === chronicleShownRef.current) return
      const wait = CHRONICLE_FRAME_MS - (performance.now() - chronicleAt)
      if (wait > 0) { chronicleWait ||= window.setTimeout(() => { chronicleWait = 0; chronicleFrame() }, wait); return }
      chronicleAt = performance.now()
      chronicleShownRef.current = now
      engineRef.current?.chronicle?.redraw()
    }
    redrawChronicleRef.current = chronicleFrame
    const off = clock.listen((y, prev) => {
      const e = engineRef.current
      if (!e) return
      const st = stateRef.current
      st.year = y
      chronRef.current.year = y
      chronicleFrame()
      st.positions = place(y)
      // Events as they happen: a ring at the place, only when the clock runs forward a little (not a jump).
      if (!reduced && st.show !== 'events' && y > prev && y - prev < 2) {
        const now = performance.now()
        for (const ev of st.events) if (ev.year > prev && ev.year <= y) st.pulses.push({ at: mercator([ev.lat, ev.lon]), t0: now })
        if (st.pulses.length && !playing.current && !pulsing) pulsing = requestAnimationFrame(pulseLoop)
      }
      if (playing.current && lineEndRef.current !== null && prev < lineEndRef.current && y >= lineEndRef.current && lineEndRef.current < pacing.max) pause.current()
      if (e.people.frame(st.positions) || Math.floor(y) !== Math.floor(prev)) relayoutRef.current()
      if (st.show !== 'events') {
        const key = ghostKey(st)
        if (key !== ghostShown.current) { ghostShown.current = key; e.ghost.redraw() }
        // A traveller under way redraws the live trails every frame; with nobody travelling only the age of the ink
        // changes, and a step of TRAIL_STEP year is finer than it can show.
        let moving = false
        for (const p of st.positions.values()) if (p?.leg) { moving = true; break }
        const step = Math.floor(y / TRAIL_STEP)
        // A ring opens over 700 ms: it is drawn every RING_FRAME_MS, not on every frame, unless the trails are drawn
        // for another reason anyway (a traveller, a new step of the year).
        const now = performance.now()
        const ring = !!st.pulses.length && now - trailAt >= RING_FRAME_MS
        // The year's step, or a traveller under way, asks for a drawing; the rate above says when one is made.
        const due = (moving || step !== trailStep) && now - trailAt >= TRAIL_FRAME_MS
        if (ring || due) { trailStep = step; trailAt = now; e.live.redraw() }
      }
      if (playing.current && !sweepingRef.current && performance.now() - lastCamera.current > CAMERA_EVERY_MS) {
        lastCamera.current = performance.now()
        const ahead = yearAtMs(pacing, msAt(pacing, y) + LOOKAHEAD_MS * speed.current) - y
        e.follow.keep(keepInView(y, ahead))
      }
    })
    // At rest: the address keeps the moment, and the camera looks once at what is shown.
    // At the end of a play the last frame leaves the pattern on screen: every route (or the one followed), in one move.
    const offSettle = clock.onSettle((y) => {
      writeYear(y)
      const e = engineRef.current
      if (!e) return
      // The last frame of a jump or a scrub may have been skipped by the frame rate: at rest the trails are drawn for
      // exactly this moment, so no line of an earlier one stays.
      if (stateRef.current.show !== 'events') { const key = ghostKey(stateRef.current); if (key !== ghostShown.current) { ghostShown.current = key; e.ghost.redraw() } e.live.redraw() }
      if ((y >= pacing.max || (lineEndRef.current !== null && y >= lineEndRef.current)) && e.follow.following) e.follow.fit(followRef.current ?? allPointsRef.current, true)
      else e.follow.keep(keepInView(y, 0))
    })
    return () => { off(); offSettle(); cancelAnimationFrame(pulsing); clearTimeout(chronicleWait); redrawChronicleRef.current = () => {} }
  }, [ready, clock.listen, clock.onSettle, pacing])

  // At 4× and 8× over the whole family, the camera frames all routes once and then holds still while they build.
  useEffect(() => {
    const e = engineRef.current
    sweepingRef.current = false
    if (!ready || !e || !clock.playing || clock.speed < SWEEP_SPEED || followPoints) return
    sweepingRef.current = true
    if (e.follow.following) e.follow.fit(allPoints, true)
  }, [ready, clock.playing, clock.speed, followPoints, allPoints])
}
