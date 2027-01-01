// Event marks: a glyph near where it happened, with "what · who" beside it while there is room.
import type * as Leaflet from 'leaflet'
import { glyphSvg } from '@/lib/map/map-glyphs'
import type { Box, Taken } from '@/lib/map/map-layout'
import type { EventKind } from '@/lib/map/map-timeline'
import { lead } from './map-people-face'
import { textWidth } from './map-people-text'

/** How long an event's mark stays on the map, fading, after its year. */
export const FADE_YEARS = 3
/** Under this zoom a mark's caption is left out: at world size the words would pile up over the faces. */
const CAPTION_ZOOM = 6

export interface Mark { key: string; lat: number; lon: number; kind: EventKind; caption: string; year: number; personId: string }
export interface MarkEl { marker: Leaflet.Marker; el: HTMLElement; cap: HTMLElement; capW: number; fade: number; slot: string; mine: boolean; concerned: boolean }
const marker = (mk: MarkEl) => mk.marker.getElement()!

export interface MarkLayer {
  L: typeof Leaflet; map: Leaflet.Map; group: Leaflet.LayerGroup
  marks: Map<string, MarkEl>
  capFont: string
  focusId: string | null
  kin: Set<string> | null
  concerned: Set<string> | null
  pick: (id: string) => void
}

/** Event marks: a glyph near where it happened, with "what · who" beside it while there is room. */
export function placeMarks(s: MarkLayer, marks: Mark[], year: number, taken: Taken, still: Taken, captions: boolean) {
  const keep = new Set<string>()
  const zoom = s.map.getZoom(), size = s.map.getSize()
  for (const e of marks) {
    const p = s.map.latLngToContainerPoint([e.lat, e.lon])
    // A mark far outside the screen is no mark at all: it would only take a DOM node and a slot.
    if (p.x < -60 || p.y < -60 || p.x > size.x + 60 || p.y > size.y + 60) continue
    // Under the town first, then beside it, then above: never on a face.
    const slots: [number, number][] = [[0, 27], [-24, 27], [24, 27], [0, -27], [-24, -27], [24, -27]]
    const i = taken.first(slots.map(([dx, dy]): Box => [p.x + dx - 9, p.y + dy - 9, p.x + dx + 9, p.y + dy + 9]))
    if (i < 0) continue
    still.add(taken.boxes.at(-1)!)
    keep.add(e.key)
    const [gx, gy] = slots[i]
    const cap: Box = [p.x + gx + 10, p.y + gy - 8, p.x + gx + 14 + textWidth(e.caption, s.capFont), p.y + gy + 8]
    const withCap = (captions || zoom >= CAPTION_ZOOM) && !taken.hit(cap)
    if (withCap) { taken.add(cap); still.add(cap) }
    let mk = s.marks.get(e.key)
    if (!mk) {
      const el = document.createElement('span')
      el.className = 'map-event-in'
      el.appendChild(document.createElement('b')).innerHTML = glyphSvg(e.kind)
      const capEl = el.appendChild(document.createElement('span'))
      capEl.textContent = e.caption
      const marker = s.L.marker([e.lat, e.lon], { keyboard: false, icon: s.L.divIcon({ className: `map-event map-event-${e.kind}`, html: el, iconSize: [0, 0] }) })
      marker.on('click', () => s.pick(e.personId))
      s.group.addLayer(marker)
      marker.getElement()!.title = e.caption
      mk = { marker, el, cap: capEl, capW: 0, fade: NaN, slot: '', mine: false, concerned: false }
      s.marks.set(e.key, mk)
    }
    const mine = s.kin ? s.kin.has(e.personId) : e.personId === s.focusId
    if (mk.mine !== mine) { mk.mine = mine; marker(mk).classList.toggle('mine', mine) }
    const concerned = !!s.concerned?.has(e.personId)
    if (mk.concerned !== concerned) { mk.concerned = concerned; marker(mk).classList.toggle('concerned', concerned) }
    const slot = `${gx},${gy}`
    if (mk.slot !== slot) { mk.slot = slot; mk.el.style.setProperty('--gx', `${gx}px`); mk.el.style.setProperty('--gy', `${gy}px`) }
    // The glyph stands beside its place, joined to it by a hairline and a dot, not left floating as a stray mark.
    lead(mk.el, gx, gy, 8, 8)
    mk.cap.classList.toggle('off', !withCap)
    const fade = Math.round((1 - ((year - e.year) / FADE_YEARS) * 0.7) * 20) / 20
    if (mk.fade !== fade) { mk.fade = fade; mk.el.style.opacity = String(fade) }
  }
  for (const [k, mk] of s.marks) if (!keep.has(k)) { s.group.removeLayer(mk.marker); s.marks.delete(k) }
}
