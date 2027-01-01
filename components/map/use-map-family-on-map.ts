'use client'
// A new family, new places or a new choice of what to show: everything on the map is laid out again. The first time, the
// moment comes from the address and the camera is set before the map is shown.
import { useEffect, useRef, type RefObject } from 'react'
import { lifeSpan, type MapTimeline } from '@/lib/map/map-timeline'
import type { useStoryClock } from './map-clock'
import type { Mark } from './map-people'
import type { usePlacer } from './map-positions'
import type { Show } from './map-timeline-bar'
import type { Engine, MapState } from './map-view-support'

export interface FamilyOnMapInput {
  box: RefObject<HTMLDivElement | null>
  engine: RefObject<Engine | null>
  state: RefObject<MapState>
  ready: boolean
  data: MapTimeline
  events: Mark[]
  show: Show
  isSuccess: boolean
  urlYear: number | null
  clock: ReturnType<typeof useStoryClock>
  placer: ReturnType<typeof usePlacer>
  keepInView: (y: number, ahead: number) => [number, number][]
  relayout: RefObject<() => void>
  onShown: () => void
  /** Who is here may have changed: an open place card closes. */
  onPeopleChanged: () => void
}

/** Returns whether the first framing has been made. */
export function useFamilyOnMap({ box, engine: engineRef, state: stateRef, ready, data, events, show, isSuccess, urlYear, clock, placer, keepInView, relayout: relayoutRef, onShown, onPeopleChanged }: FamilyOnMapInput) {
  const place = placer.place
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
    const e = engineRef.current
    if (!ready || !e) return
    const st = stateRef.current
    if (st.tracks !== data.tracks) {
      e.people.reset(new Set(data.tracks.map((x) => x.personId)))
      // Who is here may have changed under an open place card: it closes rather than list someone gone.
      onPeopleChanged()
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
      relayoutRef.current()
      e.trails.redraw()
      box.current?.classList.remove('map-waiting')
      onShown()
      return
    }
    st.positions = place(st.year)
    relayoutRef.current()
    e.trails.redraw()
  }, [ready, data, events, show, isSuccess, onShown])
  return started
}
