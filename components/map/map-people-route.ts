// The stops of the route followed: numbered circles, each with its place and year, reached as the clock goes.
import type * as Leaflet from 'leaflet'
import { freeOffset, type Box, type Taken } from '@/lib/map/map-layout'
import { routeStopLabel, stopAt, type RouteStop } from '@/lib/map/map-timeline'
import { lead, R, type Side } from './map-people-face'
import { textWidth } from './map-people-text'
import { FAN } from './map-people-stacks'

export interface RouteEl { marker: Leaflet.Marker; el: HTMLElement; num: HTMLElement; label: HTMLElement; w: number; stop: RouteStop; side: Side | null; own: boolean; shown: string; ahead: boolean }

export function makeStops(L: typeof Leaflet, group: Leaflet.LayerGroup, stops: (RouteStop & { text?: string })[], inLine: boolean, font: string): RouteEl[] {
  const route: RouteEl[] = []
    for (const stop of stops) {
      const el = document.createElement('span')
      el.className = inLine ? 'map-stop-in map-gen' : 'map-stop-in'
      const num = el.appendChild(document.createElement('b'))
      num.textContent = stop.visits.join('·')
      const label = el.appendChild(document.createElement('span'))
      const text = stop.text ?? routeStopLabel(stop)
      label.textContent = text
      const marker = L.marker([stop.lat, stop.lon], { keyboard: false, interactive: false, zIndexOffset: 15000, icon: L.divIcon({ className: 'map-stop', html: el, iconSize: [0, 0] }) })
      group.addLayer(marker)
      route.push({ marker, el, num, label, w: textWidth(text, font) + 8, stop, side: null, own: stop.text !== undefined, shown: text, ahead: false })
    }
  return route
}

/**
 * A life's stop as the clock has reached it: a place still to come is a faint number with no words, and a place
 * visited again later lists only the visits made so far. A line's generation marks keep their own words.
 */
export function reach(r: RouteEl, year: number, font: string) {
  if (r.own) return
  const at = stopAt(r.stop, year)
  const ahead = !at
  if (r.ahead !== ahead) { r.ahead = ahead; r.el.classList.toggle('ahead', ahead) }
  const shown = at ? routeStopLabel(at) : ''
  if (r.shown === shown) return
  r.shown = shown
  r.num.textContent = (at ?? r.stop).visits.join('·')
  r.label.textContent = shown
  r.w = textWidth(shown, font) + 8
}

/** The stops come before other names: the circles always, the year and place where they fit. */
export function placeStops(route: RouteEl[], map: Leaflet.Map, taken: Taken, both: (b: Box) => void, year: number, font: string) {
  const routeBoxes: { r: RouteEl; x: number; y: number; box: Box }[] = []
  // Two towns a few pixels apart (Reus and Barcelona from far out): the later mark moves aside, not under.
  // Faces are already in: a number never lands on a face.
  const circles = taken.copy()
  for (const r of route) {
    reach(r, year, font)
    const p = map.latLngToContainerPoint([r.stop.lat, r.stop.lon])
    const w = 8 + 5 * (r.stop.visits.join('·').length - 1)
    const [dx, dy] = freeOffset(circles, [p.x - w, p.y - 8, p.x + w, p.y + 8])
    const box: Box = [p.x + dx - w, p.y + dy - 8, p.x + dx + w, p.y + dy + 8]
    circles.add(box)
    both(box)
    r.el.style.setProperty('--ox', `${dx}px`)
    r.el.style.setProperty('--oy', `${dy}px`)
    // A numbered stop moved off its place keeps a hairline back to it, so the number is not read as another town.
    lead(r.el, dx, dy)
    routeBoxes.push({ r, x: p.x + dx, y: p.y + dy, box })
  }
  return routeBoxes
}
export type StopBox = ReturnType<typeof placeStops>[number]

/** Each stop's words on the side with room: close beside the number first, then out past the faces standing there. */
export function labelStops(routeBoxes: StopBox[], free: (b: Box) => boolean, both: (b: Box) => void) {
  const near = (b: Box, own: Box) => routeBoxes.some((o) => o.box !== own && b[0] - 14 < o.box[2] && b[2] + 14 > o.box[0] && b[1] < o.box[3] && b[3] > o.box[1])
  for (const { r, x, y, box: own } of routeBoxes) {
    // Close beside the number first; where faces stand on the stop, a little further out, past them.
    const h = 9, w = r.w
    const sides = (g: number): [Side, Box, number][] => [['right', [x + g, y - h, x + g + w, y + h], g], ['left', [x - g - w, y - h, x - g, y + h], g], ['below', [x - w / 2, y + g, x + w / 2, y + g + 2 * h], g], ['above', [x - w / 2, y - g - 2 * h, x + w / 2, y - g], g]]
    // With a margin at both ends, so a long name never starts right against another mark and reads as its own.
    // A place still ahead has no words yet, and keeps no room for them.
    const hit = r.ahead ? undefined : [...sides(10), ...sides(R + 2 * FAN + 6)].find(([, b]) => free(b) && !near(b, own))
    if (hit) both(hit[1])
    const side = hit?.[0] ?? null, gap = hit?.[2] ?? 10
    if (r.side !== side) { r.side = side; if (side) r.label.dataset.side = side; else delete r.label.dataset.side }
    r.label.style.setProperty('--g', `${gap}px`)
  }
}
