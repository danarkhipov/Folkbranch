// The chart's keys: + - 0 zoom and fit anywhere on the chart, arrows walk the family. Split from family-app.tsx.
import { useEffect, type MutableRefObject, type RefObject } from 'react'
import type { Family } from '@/lib/kinship'
import type { Person } from '@/lib/types'
import type { CanvasHandle } from './graph-canvas'
import { selectedId } from '@/lib/selection'

/** On the chart, arrows walk the family: up and down through generations, sideways to a spouse or a brother or sister. */
export function useChartKeys(canvasRef: RefObject<CanvasHandle | null>, lookupsRef: MutableRefObject<{ family: Family; byId?: Map<string, Person> } | null>, rootsBelowRef: MutableRefObject<boolean>) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // Zoom works anywhere on the chart, for those who cannot pinch or scroll.
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !target.closest?.('input, textarea, select, [contenteditable=true], [role=dialog], [role=listbox], [role=menu], aside')) {
        if (e.key === '+' || e.key === '=') { e.preventDefault(); return canvasRef.current?.zoomBy(1.33) }
        if (e.key === '-' || e.key === '−') { e.preventDefault(); return canvasRef.current?.zoomBy(0.75) }
        if (e.key === '0') { e.preventDefault(); return canvasRef.current?.fit() }
      }
      // Escape on a person with no card open leads out of the chart, to the buttons around it: Tab alone walks the whole family.
      if (e.key === 'Escape' && !e.defaultPrevented && !selectedId() && target.matches?.('.card-main')) {
        e.preventDefault()
        document.querySelector<HTMLElement>('.view-tools button, .bottom-row button, nav.main-bar button')?.focus()
        return
      }
      const here = target.closest?.<HTMLElement>('.pcard[data-person]')
      const family = lookupsRef.current?.family
      if (!here || !family || !e.key.startsWith('Arrow') || !target.matches('.card-main')) return
      const id = here.dataset.person!
      const parents = family.parents.get(id) ?? []
      const children = family.children.get(id) ?? []
      const side = [...(family.spouses.get(id) ?? []), ...parents.flatMap((p) => family.children.get(p) ?? []).filter((c) => c !== id)]
      const older = rootsBelowRef.current ? e.key === 'ArrowDown' : e.key === 'ArrowUp'
      const younger = rootsBelowRef.current ? e.key === 'ArrowUp' : e.key === 'ArrowDown'
      const next = older ? parents[0] : younger ? children[0] : e.key === 'ArrowRight' ? side[0] : side.at(-1)
      if (!next) return
      e.preventDefault()
      canvasRef.current?.center(next)
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`.pcard[data-person="${next}"] .card-main`)?.focus({ preventScroll: true })))
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
}
