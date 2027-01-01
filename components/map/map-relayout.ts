// Faces, names and marks laid out for the moment shown. Split from map-view.tsx.
import { useCallback, useRef, type MutableRefObject } from 'react'
import { marksAt } from '@/lib/map/map-layout'
import { bearerAt } from '@/lib/map/map-line'
import { FADE_YEARS } from './map-people'
import type { Engine, MapState } from './map-view-support'
/** Returns the layout function (stable); `setCounts` receives the number of people and event marks now on the map. */
export function useRelayout(engineRef: MutableRefObject<Engine | null>, stateRef: MutableRefObject<MapState>, setCounts: (f: (c: { people: number; events: number }) => { people: number; events: number }) => void) {
  const barsRef = useRef<{ at: number; w: number; h: number; boxes: [number, number, number, number][] }>({ at: -Infinity, w: 0, h: 0, boxes: [] })
    /** Faces, names and marks laid out for the moment shown, and the counts in the bar. */
  return useCallback(() => {
    const e = engineRef.current
    if (!e) return
    const st = stateRef.current, y = st.year
    if (st.line) e.people.setCurrent(bearerAt(st.line.thread, y))
    // A passing event's mark is a small thing: close in it points out where something happened, at world size it is
    // one stray dot among thousands. Events mode is the exception: there the marks are what the map is for.
    const marks = !marksAt(st.show, e.map.getZoom()) ? [] : st.events.filter((ev) => y - ev.year >= 0 && y - ev.year < FADE_YEARS).reverse()
    // The bars over the map hardly move: measured at most every half second, or at once when the map's size changes.
    const now = performance.now()
    const box = e.map.getContainer().getBoundingClientRect()
    if (now - barsRef.current.at > 500 || barsRef.current.w !== box.width || barsRef.current.h !== box.height) {
      barsRef.current = { at: now, w: box.width, h: box.height, boxes: [...document.querySelectorAll('.main-bar, .view-tools, .map-gaps > *, .map-bar, .map-follow, .chronicle, .chronicle-tab')].map((el): [number, number, number, number] => {
        const r = el.getBoundingClientRect()
        return [r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top]
      }) }
    }
    // In events mode the mark's words are the content, so they are kept at every zoom.
    const taken = e.people.layout(st.tracks, st.positions, marks, y, barsRef.current.boxes, st.show === 'events')
    e.names.place(e.map, taken)
    let people = 0
    for (const p of st.positions.values()) if (p) people++
    const next = { people, events: e.people.markCount }
    setCounts((c) => (c.people === next.people && c.events === next.events ? c : next))
  }, [engineRef, stateRef, setCounts])
}
