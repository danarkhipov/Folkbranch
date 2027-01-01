'use client'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Map as LeafletMap } from 'leaflet'
import { useWords } from '@/lib/client'
import { Taken } from '@/lib/map/map-layout'
import { loadAtlas } from './map-atlas'
import { MAX_ZOOM } from './map-view-support'
import { Button } from '@/components/ui/button'

export interface MapMark { id: string; lat: number; lon: number; title: string; note?: string; people: { id: string; name: string }[] }

const MAX_NAMES = 8

/** Places on a map. With `path` the marks are stops of one life, joined in order and numbered. */
export function PlaceMap({ marks, path = false, onPerson, className = 'h-72' }: { marks: MapMark[]; path?: boolean; onPerson: (id: string) => void; className?: string }) {
  const { t, lang } = useWords()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<LeafletMap | null>(null)
  const pick = useEffectEvent(onPerson)

  useEffect(() => {
    if (!box.current || !marks.length) return
    let gone = false
    const controller = new AbortController()
    let resize: ResizeObserver | undefined
    void import('leaflet').then((module) => {
      const L = ('map' in module ? module : (module as unknown as { default: typeof import('leaflet') }).default)
      if (gone || !box.current) return
      const m = L.map(box.current, { scrollWheelZoom: false, attributionControl: false, maxZoom: MAX_ZOOM, zoomSnap: 0.5 })
      map.current = m
      m.createPane('atlas').style.zIndex = '150'
      const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#a4502e'
      const points = marks.map((x) => L.latLng(x.lat, x.lon))
      if (path && points.length > 1) L.polyline(points, { color, weight: 2, dashArray: '4 6' }).addTo(m)
      marks.forEach((x, i) => {
        const dot = L.circleMarker(points[i], { radius: path ? 9 : Math.min(14, 6 + x.people.length), color, weight: 2, fillColor: color, fillOpacity: 0.35 }).addTo(m)
        if (path) dot.bindTooltip(String(i + 1), { permanent: true, direction: 'center', className: 'map-number' })
        // Built from elements, not HTML: names and places are what relatives typed.
        const card = document.createElement('div')
        card.className = 'map-card'
        const title = card.appendChild(document.createElement('strong'))
        title.textContent = path ? `${i + 1}. ${x.title}` : x.title
        if (x.note) card.appendChild(document.createElement('div')).textContent = x.note
        const names = card.appendChild(document.createElement('div'))
        x.people.slice(0, MAX_NAMES).forEach((p) => {
          const b = names.appendChild(document.createElement('button'))
          b.type = 'button'
          b.textContent = p.name
          b.onclick = () => pick(p.id)
        })
        if (x.people.length > MAX_NAMES) names.appendChild(document.createElement('span')).textContent = `+${x.people.length - MAX_NAMES}`
        dot.bindPopup(card)
      })
      if (points.length === 1) m.setView(points[0], 6)
      else m.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 7 })
      resize = new ResizeObserver(() => m.invalidateSize({ pan: false }))
      resize.observe(box.current)
      // Keep the stops and links usable even if the local atlas cannot be read.
      return loadAtlas(L, () => lang, controller.signal).then(atlas => {
        if (gone) return
        atlas.base.layer.addTo(m)
        atlas.names.group.addTo(m)
        const label = () => {
          const taken = new Taken()
          for (const point of points) {
            const { x, y } = m.latLngToContainerPoint(point)
            taken.add([x - 14, y - 14, x + 14, y + 14])
          }
          atlas.names.place(m, taken)
        }
        label()
        m.on('moveend', label)
      })
    }).catch(() => { if (!gone) setFailed(true) })
    return () => {
      gone = true
      controller.abort()
      resize?.disconnect()
      map.current?.remove()
      map.current = null
    }
  }, [lang, marks, path, retry])

  if (!marks.length) return null
  return (
    <div className={`relative z-0 overflow-hidden rounded-lg border border-border ${className}`}>
      <div ref={box} role="region" aria-label={t('Map')} className="map-box h-full w-full" />
      {failed && <Button variant="secondary" size="sm" className="absolute bottom-2 left-2 z-[1000]" onClick={() => { setFailed(false); setRetry(n => n + 1) }}>{t('Try again')}</Button>}
    </div>
  )
}
