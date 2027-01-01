'use client'
// Following a person or a line of descent: the route drawn in full ink, the clock moved into it, and the camera framing
// the whole route beside the person card, then holding still.
import { useEffect, useRef, type RefObject } from 'react'
import { bearerAt, type Thread } from '@/lib/map/map-line'
import { positionAt, routeStops, type MapTimeline, type RouteStop, type Track } from '@/lib/map/map-timeline'
import type { useStoryClock } from './map-clock'
import type { LineDraw } from './map-trails'
import { CARD_MS, writeYear, type Engine, type MapState } from './map-view-support'

export interface FollowedRouteInput {
  engine: RefObject<Engine | null>
  state: RefObject<MapState>
  ready: boolean
  started: RefObject<boolean>
  focusTrack: Track | null
  thread: Thread | null
  lineDraw: LineDraw | null
  genStops: (RouteStop & { text: string; who: string[] })[]
  followPoints: [number, number][] | null
  keepInView: (y: number, ahead: number) => [number, number][]
  clock: ReturnType<typeof useStoryClock>
  urlYear: number | null
  data: MapTimeline
  isSuccess: boolean
  cardOpen: boolean
  cardOpenRef: RefObject<boolean>
  relayout: RefObject<() => void>
  onNewRoute: () => void
  onFollowing: () => void
}

/** Returns the key of what is followed, or null. */
export function useFollowedRoute({ engine: engineRef, state: stateRef, ready, started, focusTrack, thread, lineDraw, genStops, followPoints, keepInView, clock, urlYear, data, isSuccess, cardOpen, cardOpenRef, relayout: relayoutRef, onNewRoute, onFollowing }: FollowedRouteInput) {
  const followKey = lineDraw ? `line:${lineDraw.key}` : focusTrack ? `life:${focusTrack.personId}` : null
  const followed = useRef<{ key: string | null; track: Track | null; thread: Thread | null }>({ key: null, track: null, thread: null })
  const firstFollow = useRef(true)
  useEffect(() => {
    const e = engineRef.current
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
      relayoutRef.current()
      e.trails.redraw()
      return
    }
    const first = firstFollow.current
    firstFollow.current = false
    marks()
    e.map.getContainer().classList.toggle('focusing', !!followKey)
    onNewRoute()
    const st = stateRef.current
    if (thread) {
      const keep = first && urlYear !== null && urlYear >= thread.start && urlYear <= thread.end
      if (!keep) { clock.seek(thread.start); writeYear(thread.start) }
    } else if (focusTrack && !positionAt(focusTrack, st.year)) {
      const y = focusTrack.stops[0].year
      clock.seek(y)
      writeYear(y)
    }
    relayoutRef.current()
    e.trails.redraw()
    if (!followKey && !was.key) return
    e.follow.resume()
    onFollowing()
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
    const e = engineRef.current
    if (cardWas.current === cardOpen || !ready || !e) return
    cardWas.current = cardOpen
    const points = followPoints
    if (!points || followed.current.key !== followKey) return
    e.follow.resume()
    onFollowing()
    const timer = setTimeout(() => e.follow.fit(points, true), CARD_MS)
    return () => clearTimeout(timer)
  }, [cardOpen, ready, followKey, followPoints])
  return followKey
}
