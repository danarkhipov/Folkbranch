// Makes the face of one person: its picture, its name, and what pressing, hovering and the keyboard do to it.
import type * as Leaflet from 'leaflet'
import { waitingAvatar } from '@/lib/avatar'
import type { Face } from './map-people-face'
import { textWidth } from './map-people-text'

export interface FaceActions {
  later: (img: HTMLImageElement, id: string) => void
  activate: (id: string) => void
  setActive: (id: string) => void
  roam: (id: string, d: number) => void
  hover?: (id: string | null) => void
}

export function makeFace(L: typeof Leaflet, id: string, name: string, font: string, { later, activate, setActive, roam, hover }: FaceActions): Face {
  let f: Face | null = null
  const el = document.createElement('div')
  el.className = 'map-face-in'
  el.dataset.person = id
  el.setAttribute('role', 'button')
  el.tabIndex = -1
  const img = el.appendChild(document.createElement('img'))
  // Until it is here, and if it never is, the silhouette: the picture's own background, one for all.
  img.className = 'picture-wait'
  img.style.setProperty('--wait', `url("${waitingAvatar('U')}")`)
  // The portrait comes a moment later, a few at a time: hundreds decoded at once held the first zoom for seconds.
  later(img, id)
  img.alt = ''
  // Built from text, not HTML: names and places are what relatives typed.
  const label = el.appendChild(document.createElement('span'))
  label.className = 'map-name'
  const strong = label.appendChild(document.createElement('strong'))
  const where = label.appendChild(document.createElement('span'))
  strong.textContent = name
  const marker = L.marker([0, 0], { icon: L.divIcon({ className: 'map-face', html: el, iconSize: [24, 24] }), keyboard: false })
  marker.on('click', () => activate(id))
  // Hovered or reached by the keyboard: on top, named, with where and when.
  // Their route lights up as well, as a line of descent does on the chart.
  const fineHover = () => typeof matchMedia !== 'function' || matchMedia('(hover: hover) and (pointer: fine)').matches
  const open = () => { el.classList.add('open'); marker.setZIndexOffset(30000); hover?.(f?.hoverAs ?? id) }
  const close = () => { if (document.activeElement === el || (fineHover() && el.matches(':hover'))) return; el.classList.remove('open'); marker.setZIndexOffset(f!.z); hover?.(null) }
  marker.on('mouseover', () => { if (fineHover()) open() })
  marker.on('mouseout', () => { if (fineHover()) close() })
  el.addEventListener('focus', () => { open(); setActive(id) })
  el.addEventListener('blur', close)
  el.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (d) { e.preventDefault(); e.stopPropagation(); roam(id, d); return }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); activate(id) }
  })
  f = { marker, el, name: label, strong, where, shown: false, moving: false, yields: false, focused: false, kin: false, hidden: false, unsure: false, concerned: false, gone: false, at: '', dx: NaN, dy: NaN, side: null, text: name, w: textWidth(name, font) + 8, z: 0 }
  return f
}
