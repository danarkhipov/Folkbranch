'use client'
// The family on a map through time. One story clock (map-clock) moves everyone along their journeys; the atlas
// (map-atlas), the trails (map-trails) and the faces (map-people) are drawn from it; the camera (map-follow) holds
// still unless someone would leave the view; the bar (map-timeline-bar) plays and scrubs the clock.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import 'leaflet/dist/leaflet.css'
import { appAtLeast, useAppAtLeast } from '@/lib/app-box'
import { LocateFixed, Newspaper } from 'lucide-react'
import { avatarUrl, useApp } from '@/lib/client'
import { showToast, hideToast } from '@/components/ui/toast'
import { peopleWords } from '@/lib/names'
import { aheadPoints } from '@/lib/map-camera'
import { bearerAt, threadPoints, type Thread } from '@/lib/map-line'
import { mercator } from '@/lib/map-motion'
import { msAt, yearAtMs } from '@/lib/map-pacing'

import { lifeSpan, positionAt, routePoints, routeStops, sinceAt, type Track } from '@/lib/map-timeline'
import { formatDate } from '@/lib/dates-format'
import { personName } from '@/lib/types'
import { byStanding, entryBounds, entryFade, entryMoment, pickText, type Entry } from '@/lib/chronicle'
import { loadAtlas, warmAtlas } from './map-atlas'
import { canvasLayer, type CanvasLayer } from './map-canvas'
import type { ArticleActions } from './chronicle-card'
import { useStoryClock } from './map-clock'
import { Follow } from './map-follow'
import { CARD_MS, type MapState, type Engine, MAX_ZOOM, insets, narrow, readYear, smoothTouchZoom, wheelPx, writeYear } from './map-view-support'
import { useMapFamily } from './use-map-family'
import { useRelayout } from './map-relayout'
import { AddEventButton } from './map-add-event'
import { useMapChip } from './use-map-chip'
import { useMapStory } from './use-map-story'
import { useChronicleLayer } from './use-map-chronicle-layer'
import { usePlacer } from './map-positions'
import { useMapRoom } from './use-map-room'

import { MapGaps } from './map-gaps'
import { FADE_YEARS, PeopleLayer, RING_ZOOM, type StackHit } from './map-people'
import { MapPlaceCard, type PlaceCardProps } from './map-place-card'
import { TimelineBar, type BarEra, type Show } from './map-timeline-bar'
import { agePulses, drawGhost, drawTrails, ghostKey } from './map-trails'
import { MapLegend } from './map-layers'
import { Button } from '@/components/ui/button'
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
const NO_ERAS: BarEra[] = []
/**
 * The live trails are drawn at most this often while they change: two screens a frame apart look the same, and a
 * trail 30 ms behind its traveller cannot be seen, while every frame of a big play redraws hundreds of journeys.
 */
const TRAIL_FRAME_MS = 30
/** From this speed on, a play of the whole family holds one still view of all its routes, so the pattern builds. */
const SWEEP_SPEED = 4

/** From this width the chronicle is a front page beside the map; below it, a card inside the bar. */

/**
 * `card`: whether the person card is open. Who is followed is the app's `focusId` (`p`); the two are apart here.
 * `root`: the person the tree's current view is drawn from, if it is narrowed to one; a line may end there.
 */
export default function MapView({ onShown, card: cardOpen, onCard, sideOpen = false, root = null }: { onShown: () => void; card: boolean; onCard: (open: boolean) => void; sideOpen?: boolean; root?: string | null }) {
  const { t, lang, archiveLang, dates, me, focus, byId, focusId, assistantShown } = useApp()
  const { allPoints, barEvents, barFocus, chronicle, data, entries, events, focusTrack, genStops, history, isSuccess, layers, line, lineDraw, nameOf, offered, pacing, parts, range, setLine, setParts, shapes, switches, thread, who, words } = useMapFamily(root)
  const clock = useStoryClock(pacing, data.min)
  // Play along a line runs the relay: from its start when the moment is outside it, and it stops at its end.
  const play = () => {
    if (thread && !clock.playing && (clock.at.current < thread.start || clock.at.current >= thread.end)) clock.seek(thread.start)
    clock.toggle()
  }
  const pause = useRef(clock.toggle)
  useLayoutEffect(() => { pause.current = clock.toggle })
  const [card, setCard] = useState<Omit<PlaceCardProps, 'onPick' | 'onZoom' | 'onClose'> & { lat: number; lon: number; el: HTMLElement } | null>(null)
  // Faces, marks or both, from the layers.
  const show: Show = layers.people && layers.events ? 'both' : layers.people ? 'people' : 'events'
  const [counts, setCounts] = useState({ people: 0, events: 0 })
  const [following, setFollowing] = useState(true)
  const [ready, setReady] = useState(false)
  // Read once, before anything writes the address.
  const [urlYear] = useState(() => (typeof location !== 'undefined' ? readYear() : null))
  const box = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  /**
   * Someone picked on the map is followed; on a phone the sheet stays closed until "Open" in the bar. Along a line,
   * someone in it keeps the line and the moment moves into their stretch; anyone else is followed for their own life.
   */
  const follow = (id: string) => {
    const s = thread?.stretches.find((x) => x.personId === id)
    focus(id, { center: false })
    if (narrow()) onCard(false)
    if (!s) return
    const y = clock.at.current
    if (y < s.from || y >= s.to) { clock.seek(s.from, true) }
  }
  const pick = useRef(follow)
  useLayoutEffect(() => { pick.current = follow })
  const cardOpenRef = useRef(cardOpen)
  useLayoutEffect(() => { cardOpenRef.current = cardOpen })
  const faceFor = (id: string) => (byId.get(id) ? avatarUrl(byId.get(id)!) : '')
  const faceOf = useRef(faceFor)
  useLayoutEffect(() => { faceOf.current = faceFor })
  /** What the canvas and the layout read, kept outside React. */
  const state = useRef<MapState>({ tracks: [], year: data.min, positions: new Map(), pulses: [], ink: '#2a2620', show: 'both', events: [], focus: null, line: null, points: [] })
  useLayoutEffect(() => { state.current.focus = focusTrack; state.current.line = lineDraw; state.current.routes = layers.routes; state.current.trails = layers.trails; state.current.departed = layers.departed; departedRef.current = layers.departed })
  const { chronRef, chronicleShownRef, lookRef, redrawChronicleRef } = useChronicleLayer({ engineRef: engine, ready, parts, history, entries, shapes, lang, minYear: data.min })
  // Chosen in the map's layers: the lines are drawn again at once.
  useEffect(() => { engine.current?.ghost.redraw(); engine.current?.live.redraw() }, [layers.routes, layers.trails])
  /** The places a followed route or line keeps in view, framed once when it is followed; null when no one is. */
  const followPoints = useMemo(() => (thread ? threadPoints(thread) : focusTrack ? routePoints(focusTrack) : null), [thread, focusTrack])
  const followRef = useRef(followPoints)
  useLayoutEffect(() => { followRef.current = followPoints })
  /** Where a line's play stops: its end (the present, or the end of the last life). */
  const lineEndRef = useRef<number | null>(null)
  useLayoutEffect(() => { lineEndRef.current = thread?.end ?? null })
  const tr = useRef(t)
  useLayoutEffect(() => { tr.current = t })
  const langRef = useRef(lang)
  useLayoutEffect(() => { langRef.current = lang })
  const datesRef = useRef(dates)
  useLayoutEffect(() => { datesRef.current = dates })
  /** Faces, names and marks laid out again; set below, once the layout can read the moment. */
  const relayout = useRef(() => {})
  const sweepingRef = useRef(false)
  const allPointsRef = useRef(allPoints)
  useLayoutEffect(() => { allPointsRef.current = allPoints })
  const openStack = useRef((_: StackHit) => {})

  const [atlasLost, setAtlasLost] = useState(false)
  const retryAtlas = useRef(() => {})
  // The lost world map is a notice that stays, with a way to try again (the shared Toast).
  useEffect(() => {
    if (!atlasLost) return
    showToast({ id: 'atlas-lost', text: t('The world map did not load. People and routes still show without it.'), variant: 'warning', duration: null, actions: [{ label: t('Try again'), run: () => retryAtlas.current() }] })
    return () => hideToast('atlas-lost')
  }, [atlasLost]) // eslint-disable-line react-hooks/exhaustive-deps
  const addAtlas = (atlas: Awaited<ReturnType<typeof loadAtlas>>) => {
    const e = engine.current
    if (!e) return
    atlas.base.layer.addTo(e.map)
    atlas.names.group.addTo(e.map)
    e.names = atlas.names
    relayout.current()
  }

  // The map itself, once. Our own canvases sit in their own panes: the atlas under everything, trails above it.
  useEffect(() => {
    if (!box.current) return
    let gone = false
    const atlasRequest = new AbortController()
    let fallback: ReturnType<typeof setTimeout> | undefined
    let sizeWatch: ResizeObserver | undefined
    void import('leaflet').then(async (module) => {
      const L = ('map' in module ? module : (module as unknown as { default: typeof import('leaflet') }).default)
      if (gone || !box.current) return
      // No zoom steps: a pinch on a phone ends where the fingers left it, as the trackpad one does, instead of zooming on
      // to the nearest step and sliding; + and − and a wheel notch still move one whole level.
      // The bundled public-domain atlas is credited in public/atlas/LICENSE.txt.
      const m = L.map(box.current, { zoomControl: false, attributionControl: false, maxZoom: MAX_ZOOM, zoomSnap: 0, zoomDelta: 1, wheelPxPerZoomLevel: wheelPx(L), wheelDebounceTime: 10, bounceAtZoomLimits: false, maxBoundsViscosity: 1, worldCopyJump: false, maxBounds: [[-85, -200], [85, 200]] }).setView([40, 0], 3)
      L.control.zoom({ position: 'bottomright' }).addTo(m)
      smoothTouchZoom(L, m)
      if (process.env.NODE_ENV !== 'production') (window as unknown as { __fbMap?: unknown }).__fbMap = m
      m.createPane('atlas').style.zIndex = '150'
      m.createPane('ghosts').style.zIndex = '340'
      m.createPane('trails').style.zIndex = '350'
      state.current.ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#2a2620'
      // Finished journeys on a canvas of their own, drawn when one more finishes; the live trails above, every frame.
      const ghost = canvasLayer(L, 'ghosts', (v) => { if (state.current.show !== 'events') drawGhost(v, state.current) })
      const live = canvasLayer(L, 'trails', (v) => { if (state.current.show !== 'events') drawTrails(v, state.current) })
      ghost.layer.addTo(m)
      live.layer.addTo(m)
      const css = getComputedStyle(document.documentElement), cssVar = (k: string, d: string) => css.getPropertyValue(k).trim() || d
      chronRef.current.colors = { ink: cssVar('--ink', '#2a2620'), inkSoft: cssVar('--ink-soft', '#6f685b'), accent: cssVar('--accent', '#a4502e'), paper: cssVar('--paper', '#f7f3ea'), sans: cssVar('--font-sans', 'sans-serif'), serif: cssVar('--font-serif', 'serif') }
      const trails: CanvasLayer = { layer: live.layer, redraw: () => { ghost.redraw(); live.redraw() } }
      state.current.accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#a4502e'
      const people = new PeopleLayer(L, m, { avatar: (id) => faceOf.current(id), pick: (id) => pick.current(id), stack: (h) => openStack.current(h), t: (k) => tr.current(k), date: (v) => formatDate(v, datesRef.current.lang, { format: datesRef.current.format }), people: (n) => peopleWords(n, langRef.current), hover: (id) => { state.current.hover = id ? state.current.tracks.find((t) => t.personId === id) ?? null : null; engine.current?.live.redraw() } })
      const follow = new Follow(L, m, () => insets(m), () => setFollowing(false))
      // Without the base map the family still stands and travels on plain paper, and the atlas can be asked again.
      const atlas = await loadAtlas(L, () => langRef.current, atlasRequest.signal).catch(() => null)
      if (gone) { m.remove(); return }
      engine.current = { L, map: m, people, trails, live, ghost, names: { group: L.layerGroup(), place: () => {} }, follow, chronicle: null }
      if (atlas) addAtlas(atlas)
      else setAtlasLost(true)
      retryAtlas.current = () => {
        setAtlasLost(false)
        void loadAtlas(L, () => langRef.current, atlasRequest.signal).then((a) => { if (!gone) addAtlas(a) }, () => { if (!gone) setAtlasLost(true) })
      }
      // Labels are laid out again when the map comes to rest, never during a move. A move closes the place card.
      m.on('moveend', () => relayout.current())
      m.on('movestart', () => setCard(null))
      // Leaflet hears only of the window's size: the docked chat narrows the map's box, so it is told.
      sizeWatch = new ResizeObserver(() => m.invalidateSize({ animate: false }))
      sizeWatch.observe(box.current)
      // Start the fallback only once the atlas is here. A slow file must not uncover a blank map.
      fallback = setTimeout(() => {
        if (box.current?.classList.contains('map-waiting')) { box.current.classList.remove('map-waiting'); onShown() }
      }, 1500)
      setReady(true)
    })
    return () => {
      gone = true
      atlasRequest.abort()
      clearTimeout(fallback)
      sizeWatch?.disconnect()
      engine.current?.map.remove()
      engine.current = null
      setReady(false)
      // The year leaves the address only when the map does: React may take the map down and put it straight back
      // (as it does in development), and a reload right after must still find the year there.
      setTimeout(() => { if (new URLSearchParams(location.search).get('view') !== 'map') writeYear(null) }, 0)
    }
  }, [onShown])

  const relayoutNow = useRelayout(engine, state, setCounts)
  useLayoutEffect(() => { relayout.current = relayoutNow })

  const departedRef = useRef(layers.departed)
  const placer = usePlacer(state, departedRef)
  const place = placer.place
  // The dead kept or let go: everyone is placed again, and the faces and lines follow.
  useEffect(() => {
    const st = state.current
    placer.reset(); st.positions.clear(); st.positions = place(st.year)
    relayout.current(); engine.current?.ghost.redraw(); engine.current?.live.redraw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers.departed])
  /** The places the camera should keep in view from a moment on: people now and soon, or events in events mode. */
  const keepInView = (y: number, ahead: number): [number, number][] => {
    const st = state.current
    // Following one person or a line, the camera keeps their whole route: it was framed when they were picked.
    if (followRef.current && st.show !== 'events') return followRef.current
    if (st.show === 'events') return st.events.filter((ev) => ev.year <= y + ahead && y - ev.year < FADE_YEARS).map((ev) => [ev.lat, ev.lon])
    return aheadPoints(st.tracks, y, y + ahead)
  }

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
      agePulses(state.current.pulses, performance.now())
      if (state.current.show !== 'events') engine.current?.live.redraw()
      pulsing = state.current.pulses.length && state.current.show !== 'events' ? requestAnimationFrame(pulseLoop) : 0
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
      engine.current?.chronicle?.redraw()
    }
    redrawChronicleRef.current = chronicleFrame
    const off = clock.listen((y, prev) => {
      const e = engine.current
      if (!e) return
      const st = state.current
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
      if (e.people.frame(st.positions) || Math.floor(y) !== Math.floor(prev)) relayout.current()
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
      const e = engine.current
      if (!e) return
      // The last frame of a jump or a scrub may have been skipped by the frame rate: at rest the trails are drawn for
      // exactly this moment, so no line of an earlier one stays.
      if (state.current.show !== 'events') { const key = ghostKey(state.current); if (key !== ghostShown.current) { ghostShown.current = key; e.ghost.redraw() } e.live.redraw() }
      if ((y >= pacing.max || (lineEndRef.current !== null && y >= lineEndRef.current)) && e.follow.following) e.follow.fit(followRef.current ?? allPointsRef.current, true)
      else e.follow.keep(keepInView(y, 0))
    })
    return () => { off(); offSettle(); cancelAnimationFrame(pulsing); clearTimeout(chronicleWait); redrawChronicleRef.current = () => {} }
  }, [ready, clock.listen, clock.onSettle, pacing])

  // At 4× and 8× over the whole family, the camera frames all routes once and then holds still while they build.
  useEffect(() => {
    const e = engine.current
    sweepingRef.current = false
    if (!ready || !e || !clock.playing || clock.speed < SWEEP_SPEED || followPoints) return
    sweepingRef.current = true
    if (e.follow.following) e.follow.fit(allPoints, true)
  }, [ready, clock.playing, clock.speed, followPoints, allPoints])

  // A new family, new places or a new choice of what to show: everything is laid out again.
  const started = useRef(false)
  /** The reader moved the map before the family came in: the first framing does not take their view away. */
  const touched = useRef(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const mark = () => { if (!started.current) touched.current = true }
    for (const k of ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const) el.addEventListener(k, mark, { passive: true })
    return () => { for (const k of ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const) el.removeEventListener(k, mark) }
  }, [])
  useEffect(() => {
    const e = engine.current
    if (!ready || !e) return
    const st = state.current
    if (st.tracks !== data.tracks) {
      e.people.reset(new Set(data.tracks.map((x) => x.personId)))
      // Who is here may have changed under an open place card: it closes rather than list someone gone.
      setCard(null)
      // The places of people no longer shown would otherwise stay in a map filled in place.
      st.positions.clear()
      placer.reset()
    }
    st.tracks = data.tracks
    st.events = events
    st.show = show
    // The first time the family is known, the moment comes from the address, and the map fits it without a flight.
    if (!started.current && isSuccess) {
      started.current = true
      // With no year in the address, the map opens on the first life, not on the empty start of its decade.
      const first = data.tracks.length ? Math.min(...data.tracks.map((x) => lifeSpan(x)[0])) : data.min
      const y = Math.max(data.min, Math.min(data.max, urlYear ?? first))
      clock.seek(y)
      st.pulses = []
      st.year = y
      st.positions = place(y)
      // The camera is set first and only then the map is shown: drawn before, it showed the whole world for a moment
      // and then jumped to the family.
      if (!touched.current) e.follow.fit(keepInView(y, 0), false)
      relayout.current()
      e.trails.redraw()
      box.current?.classList.remove('map-waiting')
      onShown()
      return
    }
    st.positions = place(st.year)
    relayout.current()
    e.trails.redraw()
  }, [ready, data, events, show, isSuccess, onShown])

  // Following a person: their route in full ink, numbered, everyone else quieter. If the moment is outside their life
  // it moves to their first placed event. Following a line: its thread over everything, the generations marked, and
  // the moment moves to where the line starts (unless a shared address put it inside the line). Either way the camera
  // fits the whole route or thread beside the person card, then holds still. Letting go brings the whole family back.
  const followKey = lineDraw ? `line:${lineDraw.key}` : focusTrack ? `life:${focusTrack.personId}` : null
  const followed = useRef<{ key: string | null; track: Track | null; thread: Thread | null }>({ key: null, track: null, thread: null })
  const firstFollow = useRef(true)
  useEffect(() => {
    const e = engine.current
    if (!ready || !e || !started.current) return
    const was = followed.current
    if (was.key === followKey && was.track === focusTrack && was.thread === thread) return
    followed.current = { key: followKey, track: focusTrack, thread }
    const marks = () => {
      if (lineDraw && thread) e.people.setFocus(bearerAt(thread, clock.at.current) ?? lineDraw.thread.stretches[0]?.personId ?? null, genStops, lineDraw.ids)
      else e.people.setFocus(focusTrack?.personId ?? null, focusTrack ? routeStops(focusTrack) : [])
    }
    // The same route or line with new data (a live edit, the family laid out again): drawn anew, the camera and the
    // place card stay as they are.
    if (was.key && was.key === followKey) {
      marks()
      // An edit moved their life away from the moment shown (a birth corrected later): the clock goes to it, so
      // the person followed is never missing from the map while still followed.
      if (!lineDraw && focusTrack && !positionAt(focusTrack, clock.at.current)) { const y = focusTrack.stops[0].year; clock.seek(y); writeYear(y) }
      relayout.current()
      e.trails.redraw()
      return
    }
    const first = firstFollow.current
    firstFollow.current = false
    marks()
    e.map.getContainer().classList.toggle('focusing', !!followKey)
    setCard(null)
    const st = state.current
    if (thread) {
      const keep = first && urlYear !== null && urlYear >= thread.start && urlYear <= thread.end
      if (!keep) { clock.seek(thread.start); writeYear(thread.start) }
    } else if (focusTrack && !positionAt(focusTrack, st.year)) {
      const y = focusTrack.stops[0].year
      clock.seek(y)
      writeYear(y)
    }
    relayout.current()
    e.trails.redraw()
    if (!followKey && !was.key) return
    e.follow.resume()
    setFollowing(true)
    const points = followPoints ?? keepInView(clock.at.current, 0)
    if (!followPoints || !cardOpenRef.current) { e.follow.fit(points, true); return }
    // The card is loaded on first use and slides in: fit once it stands where it will stay (or after 1.5 s anyway).
    let timer = 0, raf = 0
    const t0 = performance.now()
    const wait = () => {
      if (document.querySelector('aside.panel') || performance.now() - t0 > 1500) timer = window.setTimeout(() => e.follow.fit(points, true), CARD_MS)
      else raf = requestAnimationFrame(wait)
    }
    wait()
    return () => { clearTimeout(timer); cancelAnimationFrame(raf) }
  }, [ready, followKey, focusTrack, thread, isSuccess, data]) // eslint-disable-line react-hooks/exhaustive-deps

  // The card opened or closed while following: the room for the route changed, so it is framed again once the card
  // has slid in or out. Someone with nowhere on the map has only the card to show, so it opens for them.
  const cardWas = useRef(cardOpen)
  useEffect(() => {
    const e = engine.current
    if (cardWas.current === cardOpen || !ready || !e) return
    cardWas.current = cardOpen
    const points = followPoints
    if (!points || followed.current.key !== followKey) return
    e.follow.resume()
    setFollowing(true)
    const timer = setTimeout(() => e.follow.fit(points, true), CARD_MS)
    return () => clearTimeout(timer)
  }, [cardOpen, ready, followKey, followPoints])
  const { chip, gapsOpen, setGapsOpen, lineGapIds } = useMapChip({ who, thread, line, offered, setLine, focusTrack, data, nameOf, cardOpen, onCard, clock, isSuccess })

  // "Who is here": a stack pressed opens a card of everyone standing there now.
  const openStackNow = (h: StackHit) => {
    const st = state.current, y = Math.floor(st.year)
    const people = h.ids.flatMap((id) => {
      const track = st.tracks.find((x) => x.personId === id), pos = st.positions.get(id)
      return track && pos ? [{ id, name: track.name, person: byId.get(id), since: sinceAt(track, pos), place: pos.at.place, at: `${pos.lat},${pos.lon}` }] : []
    })
    // A stack can gather several towns that touch at this zoom: the card names the town it stands on, and each
    // person's own town beside them, rather than claiming they all live in one place.
    const anchored = people.find((p) => p.at === `${h.lat},${h.lon}`)?.place
    const r = h.el.getBoundingClientRect()
    setCard({ x: r.left + r.width / 2, y: r.top + r.height / 2, lat: h.lat, lon: h.lon, el: h.el, year: y, place: anchored ?? people[0]?.place ?? '', people })
  }
  useLayoutEffect(() => { openStack.current = openStackNow })
  const cardRef = useRef(card)
  useLayoutEffect(() => { cardRef.current = card })
  // Closed from inside it (Escape, the close button), the keyboard goes back to the stack it came from.
  const closeCard = useCallback(() => {
    const from = cardRef.current?.el, inside = !!document.activeElement?.closest('.map-place')
    setCard(null)
    if (inside && from?.isConnected) from.focus({ preventScroll: true })
  }, [])
  const zoomCard = () => {
    const e = engine.current
    if (!e || !card) return
    e.follow.release()
    e.map.flyTo([card.lat, card.lon], Math.max(RING_ZOOM + 0.5, e.map.getZoom() + 1), { duration: 0.8, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
  }

  const bar = useMapRoom(box, { assistantShown, focusId, cardOpen })

  // The chronicle beside the family: a front page on the left from 1100 px, a card inside the bar below that. Both show
  // the entries going on in the year shown, framing ones first; the chip in the bar names the first of them.
  const ordered = useMemo(() => [...entries].sort(byStanding), [entries])
  const barEras = useMemo<BarEra[]>(() => ordered.map((e) => ({ key: e.key, from: e.fromYear, to: e.toYear, title: pickText(e.title, lang, archiveLang), lead: e.lead })), [ordered, lang, archiveLang])
  const shownYear = Math.floor(clock.shown)
  const [chronicleOpen, setChronicleOpen] = useState(false)
  const [editingChronicle, setEditingChronicle] = useState<{ key: string | null } | null>(null)
  const wide1360 = useAppAtLeast(1360)
  if (chronicleOpen && (sideOpen || (cardOpen && !wide1360))) setChronicleOpen(false)
  /** An entry's headline: the moment goes inside it, and the camera frames its shape with the relatives it names. */
  const goToEntry = (entry: Entry) => {
    const e = engine.current
    if (!e) return
    e.follow.release()
    if (entryFade(entry, clock.at.current) < 0.99) clock.seek(entryMoment(entry), true)
    const shape = shapes.get(entry.key), box = shape && entryBounds(shape)
    const points: [number, number][] = box ? [box[0], box[1]] : []
    for (const l of entry.people) {
      const at = state.current.positions.get(l.personId)
      if (at) {
        const center = box ? (box[0][1] + box[1][1]) / 2 : at.lon
        points.push([at.lat, at.lon + 360 * Math.round((center - at.lon) / 360)])
      }
    }
    if (!points.length) return
    const room = insets(e.map)
    e.map.flyToBounds(points, { paddingTopLeft: [room.left, room.top], paddingBottomRight: [room.right, room.bottom], maxZoom: 7, duration: 0.8, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
  }
  const { story, setStory, storying } = useMapStory({ engineRef: engine, ready, stateRef: state, chronRef, chronicleShownRef, lookRef, relayoutRef: relayout, entries, loaded: chronicle.isSuccess, followKey, clock, chronicleOpen })
  const chronicleActions: ArticleActions = {
    onHeadline: goToEntry,
    story,
    onStory: (x) => { if (x) goToEntry(x); else if (followKey) focus(null, { center: false }); setStory(x?.key ?? null) },
    // A relative's line: the moment goes to the line's year and the map follows them.
    onPerson: (id, year) => { if (year !== undefined) clock.seek(year, true); if (!appAtLeast(1360)) setChronicleOpen(false); follow(id) },
    onHover: (id) => engine.current?.people.highlight(id),
    personFor: (id) => byId.get(id),
    nameOf: (id) => { const p = byId.get(id); return (p && personName(p)) || t('No name') },
    ...(me.role === 'owner' && !me.guest ? { onEdit: (entry: Entry) => setEditingChronicle({ key: entry.key }) } : {}),
  }
  // Who sees it, for the owner's small eye: changed under Settings > Map.
  const chronicleShow = me.role === 'owner' && !me.guest ? chronicle.data?.show : undefined

  const followAgain = () => {
    const e = engine.current
    if (!e) return
    e.follow.resume()
    setFollowing(true)
    e.follow.fit(keepInView(clock.at.current, 0), true)
  }

  const addEvent = me.role === 'owner' && !me.guest ? <AddEventButton switchesOn={switches.data?.chronicle} parts={parts} setParts={setParts} open={!!editingChronicle} onStart={() => setEditingChronicle({ key: null })} /> : undefined

  const followLabel = focusTrack ? t('Follow {name}').replace('{name}', () => focusTrack.name) : t('Follow the family')
  return (
    <>
      <div ref={box} role="region" aria-label={t('Family map')} className="family-map map-waiting fixed inset-0 z-0" />
      {history && parts && <parts.ChronicleMapDescription entries={entries} shapes={shapes} year={clock.shown} story={storying ? story : null} showTitles={words} />}
      {isSuccess && !data.tracks.length && (
        <div className="float fixed left-1/2 top-1/2 z-10 max-w-sm -translate-x-1/2 -translate-y-1/2 p-4 text-sm text-ink-soft">
          {t('No event has both a place with coordinates and a year yet. Add coordinates to places under Places.')}
        </div>
      )}
      {/* Before the bar in the page, as it is on the screen: top left, then the bar at the bottom. */}
      {words && parts && !chronicleOpen && !sideOpen && (!cardOpen || wide1360) && (me.role === 'owner' && !me.guest || ordered.length > 0 || !chronicle.isSuccess) && (
        <Button variant="bare" type="button" className="chronicle-tab float" aria-label={t('Open the chronicle')} aria-controls="chronicle-panel" aria-expanded={false} onClick={() => setChronicleOpen(true)}><Newspaper size={15} aria-hidden /><span>{t('Chronicle')}</span></Button>
      )}
      {words && parts && (
        <parts.ChroniclePage entries={ordered} shapes={shapes} year={shownYear} status={chronicle.isError ? 'error' : chronicle.isSuccess ? 'ready' : 'loading'}
          owner={me.role === 'owner' && !me.guest} personCard={cardOpen} sideOpen={sideOpen} open={chronicleOpen} onClose={() => { setChronicleOpen(false); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.chronicle-tab')?.focus()) }} onAdd={() => setEditingChronicle({ key: null })} onJump={(x) => clock.seek(entryMoment(x), true)} onRetry={() => chronicle.refetch()} actions={chronicleActions} show={chronicleShow} />
      )}
      <MapGaps data={data} only={gapsOpen ? lineGapIds : null} open={gapsOpen || undefined} onOpen={(v) => { if (!v) setGapsOpen(false) }} />
      <MapLegend />
      <div ref={bar}>
        <TimelineBar min={range.min} max={range.max} year={clock.shown} playing={clock.playing} speed={clock.speed} show={show} counts={counts}
          events={barEvents} focus={barFocus} listen={clock.listen} chip={chip} action={addEvent}
          onSeek={clock.seek} onPlay={play} onSpeed={clock.nextSpeed}
          eras={words ? barEras : NO_ERAS} />
      </div>
      {parts && editingChronicle && <parts.ChronicleEditor entryKey={editingChronicle.key} year={shownYear} show={chronicleShow} onClose={() => setEditingChronicle(null)} />}
      {!following && (
        <Button variant="bar" className="map-follow float fixed z-10 text-ink" aria-label={followLabel} onClick={followAgain} title={focusTrack ? t('The camera goes back to this person and stays with them') : t('The camera goes where people are moving; pick someone on the map to follow only them')}>
          <LocateFixed size={16} aria-hidden="true" /><span>{followLabel}</span>
        </Button>
      )}
      {card && <MapPlaceCard x={card.x} y={card.y} place={card.place} year={card.year} people={card.people} onClose={closeCard} onZoom={zoomCard} onPick={(id) => { setCard(null); follow(id) }} />}
    </>
  )
}

MapView.look = warmAtlas
