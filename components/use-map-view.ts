'use client'
// Current family view, and the card apart from the person followed on the map. Split from family-app.tsx.
import { useEffect, useState, type RefObject } from 'react'
import type { CanvasHandle } from './graph-canvas'

export type FamilyView = 'tree' | 'map' | 'fan' | 'timeline'

const params = () => new URLSearchParams(location.search)
const currentView = (): FamilyView => {
  const page = typeof location !== 'undefined' && params().get('view')
  return page === 'map' || page === 'fan' || page === 'timeline' ? page : 'tree'
}
const phone = () => matchMedia('(max-width: 640px)').matches

export function useMapView(canvas: RefObject<CanvasHandle | null>) {
  // Remembered in the address so a reload keeps it; each switch is a step Back can undo.
  const [active, setActive] = useState(currentView)
  const mapOn = active === 'map'
  // On the map, `p` is who is followed and the card is apart from it: a phone follows with the map left clear, and
  // closing the card goes on following. A link to a person on the map opens a phone on the map, not on the sheet.
  const [mapCard, setMapCard] = useState(() => typeof location === 'undefined' || !(params().get('view') === 'map' && phone()))
  const showView = (next: FamilyView) => {
    if (next === active) return
    const url = new URL(location.href)
    if (next !== 'tree') url.searchParams.set('view', next)
    else url.searchParams.delete('view')
    history.pushState(history.state, '', url)
    // The person selected in the tree is followed on the map; a phone shows them on the map, not under the sheet.
    if (next === 'map') setMapCard(!phone())
    setActive(next)
  }
  useEffect(() => {
    const back = () => setActive(currentView())
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])
  // The corner's + and − zoom whichever view is shown; on the map they press the map's own buttons, which stay hidden,
  // so a press there still counts as the reader taking over the view.
  const zoomView = (inward: boolean) => {
    if (mapOn) document.querySelector<HTMLElement>(inward ? '.leaflet-control-zoom-in' : '.leaflet-control-zoom-out')?.click()
    else canvas.current?.zoomBy(inward ? 1.33 : 0.75)
  }
  const showMap = (on: boolean) => showView(on ? 'map' : 'tree')
  return { active, showView, mapOn, mapCard, setMapCard, showMap, zoomView }
}
