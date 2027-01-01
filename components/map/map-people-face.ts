// A face on the map and the small changes made to it: each is written to the page only when it differs, since a play
// lays the same faces out again and again.
import type * as Leaflet from 'leaflet'
import { leader, type Box } from '@/lib/map/map-layout'
import { textWidth } from './map-people-text'

/** Half a face with its rings, in pixels. */
export const R = 15

export type Side = 'right' | 'left' | 'above' | 'below'
export interface Face {
  /** Whose route a hover shows: in a folded stack, the person named on top, whichever face is under the pointer. */
  hoverAs?: string
  marker: Leaflet.Marker; el: HTMLElement; name: HTMLElement; strong: HTMLElement; where: HTMLElement
  shown: boolean; moving: boolean; yields: boolean; focused: boolean; kin: boolean; hidden: boolean; unsure: boolean; concerned: boolean; gone: boolean
  at: string; dx: number; dy: number; side: Side | null; text: string; w: number; z: number
}

export function place(f: Face, lat: number, lon: number) {
  const ll = f.marker.getLatLng()
  if (ll.lat !== lat || ll.lng !== lon) f.marker.setLatLng([lat, lon])
}
export function offset(f: Face, dx: number, dy: number) {
  if (f.dx === dx && f.dy === dy) return
  f.dx = dx; f.dy = dy
  f.el.style.setProperty('--dx', `${dx}px`)
  f.el.style.setProperty('--dy', `${dy}px`)
}
export function setText(f: Face, text: string, font: string) {
  if (f.text === text) return
  f.text = text
  f.strong.textContent = text
  f.w = textWidth(text, font) + 8
}
export function setSide(f: Face, side: Side | null) {
  if (f.side === side) return
  f.side = side
  if (side) f.name.dataset.side = side
  else delete f.name.dataset.side
}
/** A class on a face, changed only when it is another: a play lays the same faces out again and again. */
export function setFlag(f: Face, key: 'moving' | 'focused' | 'kin' | 'hidden' | 'unsure' | 'concerned' | 'gone', on: boolean) {
  if (f[key] === on) return
  f[key] = on
  f.el.classList.toggle(key === 'hidden' ? 'hidden-face' : key, on)
  // A face folded into a stack is not drawn, and its marker must not catch the press meant for the stack's top.
  if (key === 'hidden') f.marker.getElement()?.classList.toggle('map-folded', on)
}
/** A traveller over a stack lets presses through to it. */
export function yieldTo(f: Face, on: boolean) {
  if (f.yields === on) return
  f.yields = on
  f.marker.getElement()?.classList.toggle('map-yield', on)
}
export function setZ(f: Face, z: number) { if (f.z !== z) { f.z = z; if (!f.el.classList.contains('open')) f.marker.setZIndexOffset(z) } }
export function setLabel(f: Face, text: string) { if (f.el.getAttribute('aria-label') !== text) f.el.setAttribute('aria-label', text) }
/** A dot on the town's own point, so a face fanned or ringed aside still reads as standing there. */
export function anchor(f: Face, on: boolean) { f.marker.getElement()?.classList.toggle('anchored', on) }
/**
 * A hairline from a mark drawn (dx, dy) away from its place back to the place. (x, y) is the mark's own centre
 * inside its element: the face and the numbered stop have theirs at 0,0, an event's glyph at 8,8.
 */
export function lead(el: HTMLElement, dx: number, dy: number, x = 0, y = 0) {
  const l = leader(dx, dy)
  if (!l.moved) { el.classList.remove('moved'); return }
  el.style.setProperty('--lx', `${x}px`)
  el.style.setProperty('--ly', `${y}px`)
  el.style.setProperty('--ll', `${l.len}px`)
  el.style.setProperty('--la', `${l.angle}rad`)
  el.style.setProperty('--px', `${x - dx}px`)
  el.style.setProperty('--py', `${y - dy}px`)
  el.classList.add('moved')
}
/** Where a face's label would go on each side, as boxes on screen, for a face drawn at x, y. */
export function sides(f: Face, x: number, y: number, prefer: Side[]): Box[] {
  const h = 9, w = f.w
  const at: Record<Side, Box> = {
    right: [x + R, y - h, x + R + w, y + h],
    left: [x - R - w, y - h, x - R, y + h],
    above: [x - w / 2, y - R - 2 * h, x + w / 2, y - R],
    below: [x - w / 2, y + R, x + w / 2, y + R + 2 * h],
  }
  return prefer.map((s) => at[s])
}
