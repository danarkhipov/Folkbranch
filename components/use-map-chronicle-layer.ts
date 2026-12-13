// The chronicle on the map: its state kept outside React, and its canvas and names once the code is in. Split from map-view.tsx.
import { useLayoutEffect, useEffect, useRef, type MutableRefObject } from 'react'
import { pickText, type Entry, type Shape } from '@/lib/chronicle'
import { canvasLayer } from './map-canvas'
import type { ChronicleState } from './map-chronicle'
import type { ChronicleParts } from './use-map-family'
import type { Engine } from './map-view-support'
export function useChronicleLayer({ engineRef, ready, parts, history, entries, shapes, lang, minYear }: { engineRef: MutableRefObject<Engine | null>; ready: boolean; parts: ChronicleParts | null; history: boolean; entries: Entry[]; shapes: Map<string, Shape>; lang: string; minYear: number }) {
  /** What the chronicle's canvas reads, kept outside React; `chronicleShown` is the look it last drew. */
  const chronRef = useRef<ChronicleState>({ entries: [], shapes: new Map(), year: minYear, story: null, name: (x) => pickText(x, lang), colors: { ink: '#2a2620', inkSoft: '#6f685b', accent: '#a4502e', paper: '#f7f3ea', sans: 'sans-serif', serif: 'serif' } })
  const chronicleShownRef = useRef('')
  /** What the chronicle would draw at a moment, while its shapes are on the map; null while they are not. */
  const lookRef = useRef<ChronicleParts['chronicleLook'] | null>(null)
  /** Draws the chronicle again if what it shows changed, at most every CHRONICLE_FRAME_MS; set with the clock below. */
  const redrawChronicleRef = useRef(() => {})
  useLayoutEffect(() => {
    const c = chronRef.current
    c.entries = entries; c.shapes = shapes; c.name = (x) => pickText(x, lang)
    chronicleShownRef.current = lookRef.current?.(c, c.year) ?? ''
    engineRef.current?.chronicle?.redraw()
  }, [entries, shapes, lang, ready])

  // The history on the map, once its code is in: the shapes on a canvas over the atlas and under the family, their
  // names just above, never in the way of a click. Switched off, both leave the map.
  useEffect(() => {
    const e = engineRef.current
    if (!ready || !e || !parts || !history) return
    const { L, map: m } = e
    for (const [name, z] of [['chronicle', '160'], ['chronicleNames', '161']] as const) {
      if (m.getPane(name)) continue
      const pane = m.createPane(name)
      pane.style.zIndex = z
      pane.style.pointerEvents = 'none'
    }
    const canvas = canvasLayer(L, 'chronicle', (v) => parts.drawChronicle(v, chronRef.current))
    canvas.layer.addTo(m)
    const names = new parts.ChronicleNames(L, m, 'chronicleNames')
    e.chronicle = { layer: canvas.layer, redraw: () => { canvas.redraw(); names.update(chronRef.current) } }
    // Names show from a zoom on: looked at again when a zoom ends.
    const zoomed = () => names.update(chronRef.current)
    m.on('zoomend', zoomed)
    lookRef.current = parts.chronicleLook
    chronicleShownRef.current = parts.chronicleLook(chronRef.current, chronRef.current.year)
    e.chronicle.redraw()
    // A moving front's next step, traced in the worker, is drawn as soon as it comes in.
    const offMorph = parts.onMorph(() => redrawChronicleRef.current())
    return () => {
      offMorph()
      m.off('zoomend', zoomed)
      canvas.layer.remove()
      names.clear()
      lookRef.current = null
      chronicleShownRef.current = ''
      e.chronicle = null
    }
  }, [ready, parts, history])
  return { chronRef, chronicleShownRef, lookRef, redrawChronicleRef }
}
