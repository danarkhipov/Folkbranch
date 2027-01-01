'use client'
// The Leaflet map itself, made once: our canvases in their panes, the faces, the camera and the offline world map.
import { useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import 'leaflet/dist/leaflet.css'
import { hideToast, showToast } from '@/components/ui/toast'
import { formatDate } from '@/lib/dates-format'
import type { useApp } from '@/lib/client'
import { peopleWords } from '@/lib/names'
import { loadAtlas } from './map-atlas'
import { canvasLayer, type CanvasLayer } from './map-canvas'
import { Follow } from './map-follow'
import { PeopleLayer, type StackHit } from './map-people'
import { drawGhost, drawTrails } from './map-trails'
import { insets, MAX_ZOOM, smoothTouchZoom, wheelPx, writeYear, type Engine, type MapState } from './map-view-support'
import type { useChronicleLayer } from './use-map-chronicle-layer'

type App = ReturnType<typeof useApp>

/** What the map calls back into, always the newest. */
export interface MapHandlers {
  faceOf: RefObject<(id: string) => string>
  pick: RefObject<(id: string) => void>
  openStack: RefObject<(h: StackHit) => void>
  tr: RefObject<App['t']>
  datesRef: RefObject<App['dates']>
  langRef: RefObject<App['lang']>
  chronRef: ReturnType<typeof useChronicleLayer>['chronRef']
}

export interface MapInput {
  box: RefObject<HTMLDivElement | null>
  engine: RefObject<Engine | null>
  state: RefObject<MapState>
  handlers: MapHandlers
  relayout: RefObject<() => void>
  onShown: () => void
  onUserLeft: () => void
  onMove: () => void
  setReady: Dispatch<SetStateAction<boolean>>
}

export function useLeafletMap({ box, engine: engineRef, state: stateRef, handlers, relayout: relayoutRef, onShown, onUserLeft, onMove, setReady }: MapInput) {
  const { faceOf, pick, openStack, tr, datesRef, langRef, chronRef } = handlers
  const [atlasLost, setAtlasLost] = useState(false)
  const retryAtlas = useRef(() => {})
  // The lost world map is a notice that stays, with a way to try again (the shared Toast).
  useEffect(() => {
    if (!atlasLost) return
    showToast({ id: 'atlas-lost', text: tr.current('The world map did not load. People and routes still show without it.'), variant: 'warning', duration: null, actions: [{ label: tr.current('Try again'), run: () => retryAtlas.current() }] })
    return () => hideToast('atlas-lost')
  }, [atlasLost]) // eslint-disable-line react-hooks/exhaustive-deps
  const addAtlas = (atlas: Awaited<ReturnType<typeof loadAtlas>>) => {
    const e = engineRef.current
    if (!e) return
    atlas.base.layer.addTo(e.map)
    atlas.names.group.addTo(e.map)
    e.names = atlas.names
    relayoutRef.current()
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
      stateRef.current.ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#2a2620'
      // Finished journeys on a canvas of their own, drawn when one more finishes; the live trails above, every frame.
      const ghost = canvasLayer(L, 'ghosts', (v) => { if (stateRef.current.show !== 'events') drawGhost(v, stateRef.current) })
      const live = canvasLayer(L, 'trails', (v) => { if (stateRef.current.show !== 'events') drawTrails(v, stateRef.current) })
      ghost.layer.addTo(m)
      live.layer.addTo(m)
      const css = getComputedStyle(document.documentElement), cssVar = (k: string, d: string) => css.getPropertyValue(k).trim() || d
      chronRef.current.colors = { ink: cssVar('--ink', '#2a2620'), inkSoft: cssVar('--ink-soft', '#6f685b'), accent: cssVar('--accent', '#a4502e'), paper: cssVar('--paper', '#f7f3ea'), sans: cssVar('--font-sans', 'sans-serif'), serif: cssVar('--font-serif', 'serif') }
      const trails: CanvasLayer = { layer: live.layer, redraw: () => { ghost.redraw(); live.redraw() } }
      stateRef.current.accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#a4502e'
      const people = new PeopleLayer(L, m, { avatar: (id) => faceOf.current(id), pick: (id) => pick.current(id), stack: (h) => openStack.current(h), t: (k) => tr.current(k), date: (v) => formatDate(v, datesRef.current.lang, { format: datesRef.current.format }), people: (n) => peopleWords(n, langRef.current), hover: (id) => { stateRef.current.hover = id ? stateRef.current.tracks.find((t) => t.personId === id) ?? null : null; engineRef.current?.live.redraw() } })
      const follow = new Follow(L, m, () => insets(m), () => onUserLeft())
      // Without the base map the family still stands and travels on plain paper, and the atlas can be asked again.
      const atlas = await loadAtlas(L, () => langRef.current, atlasRequest.signal).catch(() => null)
      if (gone) { m.remove(); return }
      engineRef.current = { L, map: m, people, trails, live, ghost, names: { group: L.layerGroup(), place: () => {} }, follow, chronicle: null }
      if (atlas) addAtlas(atlas)
      else setAtlasLost(true)
      retryAtlas.current = () => {
        setAtlasLost(false)
        void loadAtlas(L, () => langRef.current, atlasRequest.signal).then((a) => { if (!gone) addAtlas(a) }, () => { if (!gone) setAtlasLost(true) })
      }
      // Labels are laid out again when the map comes to rest, never during a move. A move closes the place card.
      m.on('moveend', () => relayoutRef.current())
      m.on('movestart', () => onMove())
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
      engineRef.current?.map.remove()
      engineRef.current = null
      setReady(false)
      // The year leaves the address only when the map does: React may take the map down and put it straight back
      // (as it does in development), and a reload right after must still find the year there.
      setTimeout(() => { if (new URLSearchParams(location.search).get('view') !== 'map') writeYear(null) }, 0)
    }
  }, [onShown])
}
