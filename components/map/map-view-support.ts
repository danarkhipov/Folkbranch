// Map view support: the zoom feel, the address keys, and the room the camera leaves. Pure of React; split from map-view.tsx.
import type * as Leaflet from 'leaflet'
import { GAP_LABEL } from './map-gaps'
import type { Follow, Insets } from './map-follow'
import type { Mark, PeopleLayer } from './map-people'
import type { Show } from './map-timeline-bar'
import type { TrailState } from './map-trails'
import type { CanvasLayer } from './map-canvas'
import type { MapTimeline } from '@/lib/map/map-timeline'
/**
 * The closest the reader can zoom. The bundled coast (Natural Earth 1:50m, simplified) turns to visible facets past
 * this; a crowded town's ring (RING_ZOOM) still opens below it.
 */
export const MAX_ZOOM = 8.5
/**
 * Wheel pixels per zoom level, so one notch of a mouse wheel zooms about one level on every system, as on Google
 * Maps. Leaflet first divides a wheel's pixels by a factor that differs by system and screen; this undoes it.
 */
export const wheelPx = (L: typeof import('leaflet')) => {
  const dpr = window.devicePixelRatio || 1
  const b = L.Browser as typeof L.Browser & { linux: boolean; mac: boolean }
  const factor = b.linux && b.chrome ? dpr : b.mac ? dpr * 3 : 2 * dpr
  return 70 / factor
}
/**
 * A trackpad or touch mouse sends many small wheel steps, a mouse wheel few large ones. A small step zooms the map at
 * once, every frame, the way Leaflet follows two fingers on a phone; the family is laid out again when the gesture
 * ends. TOUCH_RATE is zoom levels per pixel: a pinch or a two-finger swipe covers ground as on Google Maps.
 */
const TOUCH_RATE = 0.013
const isTouchStep = (e: WheelEvent) => e.deltaMode === 0 && Math.abs(e.deltaY) < 50 && e.deltaY !== Math.round(e.deltaY / 10) * 10 || (e.ctrlKey && Math.abs(e.deltaY) < 50)

/** Touch steps take the pinch path; a wheel notch keeps Leaflet's own one-level animated zoom. */
export function smoothTouchZoom(L: typeof import('leaflet'), m: import('leaflet').Map) {
  type Inner = import('leaflet').Map & { _moveStart: (zoom: boolean, noMove: boolean) => void; _move: (c: import('leaflet').LatLng, z: number, o: object) => void; _moveEnd: (zoomChanged: boolean) => void }
  const map = m as Inner
  const wheel = (m as unknown as { scrollWheelZoom: { _onWheelScroll: (e: WheelEvent) => void; removeHooks: () => void; addHooks: () => void } }).scrollWheelZoom
  const own = wheel._onWheelScroll
  let zoom: number | null = null, center = m.getCenter(), frame = 0, done = 0
  // The gesture ends where the fingers left it: snapping to the nearest zoom step would zoom on by itself and slide the
  // map, since the centre was worked out for the zoom the fingers chose. Leaflet is told the move is over, so the
  // family is laid out again.
  const finish = () => {
    if (zoom === null) return
    cancelAnimationFrame(frame)
    map._move(center, zoom, { pinch: true, round: false })
    map._moveEnd(true)
    zoom = null
  }
  wheel.removeHooks()
  wheel._onWheelScroll = function (this: typeof wheel, e: WheelEvent) {
    if (!isTouchStep(e)) return own.call(this, e)
    e.preventDefault()
    if (zoom === null) { zoom = m.getZoom(); map._moveStart(true, false) }
    const next = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), zoom - e.deltaY * TOUCH_RATE))
    // The point under the fingers stays under them, as on a map in the hand.
    const at = m.mouseEventToContainerPoint(e), half = m.getSize().divideBy(2)
    const there = m.containerPointToLatLng(at)
    center = m.unproject(m.project(there, next).subtract(at.subtract(half)), next)
    zoom = next
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => { if (zoom !== null) map._move(center, zoom, { pinch: true, round: false }) })
    clearTimeout(done)
    done = window.setTimeout(finish, 140)
  }
  wheel.addHooks()
  void L
}

/** The moment kept in the address next to `view` and `p` (?y=1889), so a view can be shared and reloaded. */
export const readYear = () => { const v = Number(new URLSearchParams(location.search).get('y')); return v > 0 && Number.isFinite(v) ? v : null }
export const writeYear = (y: number | null) => {
  const url = new URL(location.href)
  if (y === null) url.searchParams.delete('y')
  else url.searchParams.set('y', String(Math.round(y * 10) / 10))
  history.replaceState(null, '', url)
}

/** The line of descent followed, kept in the address as its ancestor (?line=<id>), next to `p`. */
export const readLine = () => new URLSearchParams(location.search).get('line')
export const writeLine = (id: string | null) => {
  const url = new URL(location.href)
  if (id === null) url.searchParams.delete('line')
  else url.searchParams.set('line', id)
  history.replaceState(null, '', url)
}

/** Who the map follows: one person's life, or a line of descent (the ancestor first, the end last). */
export interface Followed { mode: 'life' | 'line'; ids: string[] }

/** Why someone has no place on the map yet, in a few words: their first two gaps ("Birth — place unknown"). */
export function missingFor(data: MapTimeline, id: string, t: (k: string) => string): string {
  const gaps = data.absent.find((a) => a.personId === id)?.gaps ?? data.missing.filter((m) => m.personId === id)
  if (!gaps.length) return t('no events written')
  return gaps.slice(0, 2).map((g) => `${g.what} — ${t(GAP_LABEL[g.gap])}`).join('; ') + (gaps.length > 2 ? ` +${gaps.length - 2}` : '')
}

/** A phone: the person card is a sheet over most of the map, so picking someone follows them with the card closed. */
export const narrow = () => matchMedia('(max-width: 640px)').matches

/** Room the camera leaves around people: the bars at the top and bottom as they are drawn, and names to the right. */
export function insets(m: Leaflet.Map): Insets {
  const mr = m.getContainer().getBoundingClientRect()
  const h = mr.height || m.getSize().y, w = mr.width || m.getSize().x
  let top = 12, bottom = 12, right = 0
  for (const el of document.querySelectorAll('.main-bar, .map-gaps > button, .map-bar, .chronicle-tab')) {
    const r = el.getBoundingClientRect()
    if (!r.height) continue
    const rTop = r.top - mr.top, rBottom = r.bottom - mr.top
    if (rTop + r.height / 2 < h / 2) top = Math.max(top, rBottom + 8)
    else bottom = Math.max(bottom, h - rTop + 8)
  }
  const rail = document.querySelector('.view-tools')?.getBoundingClientRect()
  if (rail?.width) right = Math.max(right, Math.round(mr.right - rail.left + 8))
  // The person card covers the right side on a wide screen, and the lower part of a phone's (a sheet over the bars).
  const panel = document.querySelector('aside.panel')?.getBoundingClientRect()
  let sheet = false
  if (panel?.width) {
    const pLeft = panel.left - mr.left, pTop = panel.top - mr.top
    if (pLeft > w * 0.35) right = Math.max(right, w - pLeft + 16)
    else if (pTop > h * 0.15) { bottom = h - pTop + 8; sheet = true }
  }
  const isNarrow = w < 640
  // The chronicle's front page stands on the left on a wide screen.
  const page = document.querySelector('aside.chronicle')?.getBoundingClientRect()
  if (page?.height && w < 1100) { bottom = Math.max(bottom, h - (page.top - mr.top) + 8); sheet = true }
  const left = Math.max(isNarrow ? 32 : 64, page?.width && w >= 1100 ? Math.round(page.right - mr.left + 16) : 0)
  // A name above a face and an event's mark below it need a little more room, unless a sheet or short landscape leaves only a strip.
  const roomy = !sheet && h - top - bottom > 220
  let padTop = top + (roomy ? 24 : 6), padBottom = bottom + (roomy ? 34 : 8)
  const maxVert = Math.max(0, h - 48)
  if (padTop + padBottom > maxVert && padTop + padBottom > 0) {
    const k = maxVert / (padTop + padBottom)
    padTop = Math.round(padTop * k)
    padBottom = Math.round(padBottom * k)
  }
  return { top: padTop, bottom: padBottom, left, right: Math.max(right, isNarrow ? Math.round(w * 0.22) : Math.min(200, Math.round(w * 0.14))) }
}

/** The room the assistant's button takes above the timeline: its height and a gap. */
export const ASSISTANT_ROOM = 52
/** The person card slides in over this long; the camera fits a route once it is there. */
export const CARD_MS = 380

/** What the map holds once Leaflet has loaded: the map, its layers and the camera. */
export interface Engine { L: typeof Leaflet; map: Leaflet.Map; people: PeopleLayer; trails: CanvasLayer; live: CanvasLayer; ghost: CanvasLayer; names: { group: Leaflet.LayerGroup; place: (m: Leaflet.Map, taken: import('@/lib/map/map-layout').Taken) => void }; follow: Follow; chronicle: CanvasLayer | null }

/** What the canvas and the layout read, kept outside React. */
export type MapState = TrailState & { show: Show; events: Mark[]; points: [number, number][] }
