'use client'
// The view's corner: zoom, tree or map, the layers and the legend's button. Split from chart-bars.tsx.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { appRight } from '@/lib/app-box'
import { followCard } from '@/lib/follow-card'
import { BookMarked, ChartNoAxesGantt, createLucideIcon, GitFork, Layers, Map as MapIcon } from 'lucide-react'
import type { FamilyView } from './use-map-view'
import { useT } from '@/lib/client'
import { cn } from '@/lib/utils'
import { lazyPart } from './lazy'
import { ChartLayers } from './genogram-chart'
import { setLegendOpen, useLegendOpen } from '@/lib/legend-open'
import { setLegendRight } from './legend-anchor'
import { closeLegend } from './legend-panel'
import { setRootVar, removeRootVar } from '@/lib/root-var'
import { Button } from '@/components/ui/button'
import { ActionIcon } from '@/components/ui/action-button'

const FanIcon = createLucideIcon('AncestorFan', [
  ['path', { d: 'M2 17a10 10 0 0 1 20 0H2Zm5 0a5 5 0 0 1 10 0M12 7v10M5 10l3.5 3.5M19 10l-3.5 3.5', key: 'fan' }],
])

// The map's layers come with the map, not with the tree. Their button keeps its place until then, so nothing under it moves.
const MapLayers = lazyPart(() => import('./map/map-layers').then((m) => m.MapLayers), {
  rank: 9, name: 'map', stand: () => <Button variant="bar" className="relative" disabled aria-hidden><Layers size={16} /></Button>,
})

/** A single keyboard stop for all four views. The rail follows the open card. */
export function ViewTools({ children, phone, active, onChange, onZoom, folded }: { children?: React.ReactNode; phone: boolean; active: FamilyView; onChange: (view: FamilyView) => void; onZoom: (inward: boolean) => void; folded: boolean }) {
  const t = useT()
  const map = active === 'map'
  const extra = active === 'fan' || active === 'timeline'
  const box = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLDivElement>(null)
  const [right, setRight] = useState(12)
  // An open card covers the right edge, so the corner moves to its left and follows it as it is resized.
  useLayoutEffect(() => {
    let panel: HTMLElement | null = null
    // The card stands 12 px from the right edge, so its width is all that is needed (and a width does not change as the card slides in).
    const set = () => setRight(panel && !matchMedia('(max-width: 640px)').matches && !panel.classList.contains('full') ? panel.offsetWidth + 20 : 12)
    // Told by the card as it is drawn: the rail is in its new place in the card's first frame.
    const stop = followCard((now) => { panel = now; set() })
    addEventListener('resize', set)
    return () => { stop(); removeEventListener('resize', set) }
  }, [])
  // The map's timeline keeps clear of the corner: the room it takes with its gap is published, none while hidden.
  useLayoutEffect(() => {
    const el = box.current!
    const set = () => {
      const shown = !folded && getComputedStyle(el).position === 'fixed'
      setRootVar('--view-tools-w', shown && !matchMedia('(max-width: 640px)').matches ? `${el.offsetWidth + 8}px` : '0px')
      setRootVar('--view-tools-h', shown ? `${el.offsetHeight + 8}px` : '0px')
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    addEventListener('resize', set)
    return () => { ro.disconnect(); removeEventListener('resize', set); removeRootVar('--view-tools-w'); removeRootVar('--view-tools-h') }
  }, [folded])
  // The legend panel opens to the left of the rail, wherever the rail is: its distance from the edge is published.
  const width = useRef(0)
  const publish = useEffectEvent(() => { width.current = box.current!.offsetWidth; setLegendRight(Math.round(appRight() - box.current!.getBoundingClientRect().left) + 8) })
  useLayoutEffect(() => {
    const el = box.current!
    // The observer reports once as it starts, after the page is laid out; reading here would lay it out first. Published in the next
    // frame: the bottom row changes its size by it, which inside the same report is an error of its own ("ResizeObserver loop").
    let frame = 0
    const set = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => publish()) }
    const ro = new ResizeObserver(set)
    ro.observe(el)
    addEventListener('resize', set)
    return () => { cancelAnimationFrame(frame); ro.disconnect(); removeEventListener('resize', set) }
  }, [map])
  // Moved aside for a card, its size stays, so its place is known without laying the page out: the row and the legend move with it.
  useLayoutEffect(() => { if (width.current && !matchMedia('(max-width: 640px)').matches) setLegendRight(right + width.current + 8) }, [right])
  useEffect(() => () => setLegendRight(null), [])
  const options = [
    ['tree', t('Tree'), t('Back to the family tree.'), GitFork],
    ['map', t('Map'), t('Who lived where, year by year.'), MapIcon],
    ['fan', t('Ancestor fan'), t('all ancestors in one picture'), FanIcon],
    ['timeline', t('Family timeline'), t('Years of life_years'), ChartNoAxesGantt],
  ] as const
  const keys = (e: React.KeyboardEvent) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    e.stopPropagation()
    const index = (options.findIndex(([id]) => id === active) + delta + options.length) % options.length
    onChange(options[index][0])
    pick.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[index]?.focus()
  }
  return (
    <div ref={box} inert={folded} className={cn('float view-tools fixed bottom-3 z-10 flex flex-col p-1', folded && 'folded')} style={{ '--tools-right': `${right}px` } as React.CSSProperties}>
      {!extra && <>
        {map ? <MapLayers phone={phone} /> : <ChartLayers phone={phone} />}
        <LegendButton map={map} />
        <span className="mx-1 my-1 h-px bg-border" aria-hidden />
        <Button variant="bar" className="view-zoom" title={t('Zoom in_near')} data-hint={t('Show people larger.')} aria-label={t('Zoom in_near')} onClick={() => onZoom(true)}><ActionIcon action="zoomIn" size={16} /></Button>
        <Button variant="bar" className="view-zoom" title={t('Zoom out_far')} data-hint={t('Fit more people on screen.')} aria-label={t('Zoom out_far')} onClick={() => onZoom(false)}><ActionIcon action="zoomOut" size={16} /></Button>
        <span className="view-zoom mx-1 my-1 h-px bg-border" aria-hidden />
      </>}
      <div ref={pick} role="radiogroup" aria-label={t('How to show')} onKeyDown={keys} className="flex flex-col gap-0.5">
        {options.map(([id, label, hint, Icon]) => (
          <Button key={id} variant="bar" icon role="radio" aria-label={label} aria-checked={active === id} data-warm={id === 'map' ? 'map' : undefined} tabIndex={active === id ? 0 : -1} title={hint} data-hint={hint} on={active === id} onClick={() => { onChange(id) }}>
            <Icon size={18} className={id === 'tree' ? 'rotate-180' : undefined} />
          </Button>
        ))}
      </div>
      {children}
    </div>
  )
}

/**
 * The legend's one button, on the rail under the layers, the same on the chart and on the map. It opens the legend
 * beside the rail and closes it again.
 */
function LegendButton({ map }: { map: boolean }) {
  const t = useT()
  const view = map ? 'map' : 'chart'
  const open = useLegendOpen(view)
  return (
    <Button variant="bar" icon className="legend-toggle" on={open} aria-label={t('Legend_panel')} aria-expanded={open} aria-controls="view-legend"
      title={open ? t('Fold the legend') : t('Show the legend')} data-hint={map ? t('What the marks on the map mean') : t('What the lines, rings and colors mean.')} onClick={() => setLegendOpen(view, !open)} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); closeLegend(view) } }}>
      <BookMarked size={16} />
    </Button>
  )
}
