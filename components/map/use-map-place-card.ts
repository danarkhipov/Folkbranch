'use client'
// "Who is here": a stack of faces pressed opens a card of everyone standing there now.
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { sinceAt } from '@/lib/map/map-timeline'
import type { Person } from '@/lib/types'
import { RING_ZOOM, type StackHit } from './map-people'
import type { PlaceCardProps } from './map-place-card'
import type { Engine, MapState } from './map-view-support'

export type OpenPlace = Omit<PlaceCardProps, 'onPick' | 'onZoom' | 'onClose'> & { lat: number; lon: number; el: HTMLElement }

export function usePlaceCard(engineRef: RefObject<Engine | null>, stateRef: RefObject<MapState>, byId: Map<string, Person>) {
  const [card, setCard] = useState<OpenPlace | null>(null)
  const openStack = useRef((_: StackHit) => {})
  const openStackNow = (h: StackHit) => {
    const st = stateRef.current, y = Math.floor(st.year)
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
    const e = engineRef.current
    if (!e || !card) return
    e.follow.release()
    e.map.flyTo([card.lat, card.lon], Math.max(RING_ZOOM + 0.5, e.map.getZoom() + 1), { duration: 0.8, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
  }
  const close = useCallback(() => setCard(null), [])
  return { card, close, closeCard, zoomCard, openStack }
}
