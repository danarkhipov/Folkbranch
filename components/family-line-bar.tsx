'use client'
// The bar over a selected family line: what kind of link it is, and the ways to change or remove it. It is inside the
// scaled chart and keeps one size on the screen. Split from graph-canvas.tsx.
import { useEffect, type RefObject } from 'react'
import { useApp } from '@/lib/client'
import { appHeight, appLeft, appRight } from '@/lib/app-box'
import { unionEnd } from '@/lib/types'
import { useChartLayers } from '@/lib/chart-layers'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { ActionIcon } from '@/components/ui/action-button'
import { TieAddButton } from './tie-linkbar'
import type { useLineSelection } from './chart-selection'

/** The bar of a relationship line comes in the same file (relationship-hosts.tsx). */
export { TieLinkbar } from './tie-linkbar'

/**
 * The bar of a family line stands over the line; by an edge of the screen it moves in, and at the top it goes under the
 * line. It is inside the scaled chart, so a move of the screen's pixels is divided by the scale.
 */
function keepOnScreen(bar: HTMLElement) {
  bar.style.removeProperty('--dx')
  bar.style.removeProperty('--dy')
  const r = bar.getBoundingClientRect()
  const k = Number(bar.style.getPropertyValue('--k')) || 1
  const left = appLeft() + 8, right = appRight() - 8
  // The line has been panned away: its bar goes with it, not stays at the edge.
  if (r.right < left || r.left > right || r.bottom + r.height + 16 < 0 || r.top > appHeight()) return
  const dx = r.left < left ? left - r.left : r.right > right ? right - r.right : 0
  const dy = r.top < 8 ? Math.max(8 - r.top, r.height + 16) : r.bottom > appHeight() - 8 ? appHeight() - 8 - r.bottom : 0
  if (dx) bar.style.setProperty('--dx', `${dx / k}px`)
  if (dy) bar.style.setProperty('--dy', `${dy / k}px`)
}

export function FamilyLineBar({ selection, world: worldRef, canvas: canvasRef }: { selection: ReturnType<typeof useLineSelection>; world: RefObject<HTMLDivElement | null>; canvas: RefObject<HTMLDivElement | null> }) {
  const { t } = useApp()
  const layers = useChartLayers()
  const { sel, selEdges, selUnion, tiePair, linkbar: barRef, removeSelected, patchSelected } = selection
  const parentKinds = new Set(selEdges.flatMap((e) => e.links.map((l) => l.kind)))
  const parentKind = parentKinds.size === 1 ? parentKinds.values().next().value ?? '' : ''
  // The bar over a family line keeps one size on the screen: the chart's scale is not inherited (a pan would restyle
  // every card), so the bar is handed it as the chart moves.
  useEffect(() => {
    const bar = barRef.current, w = worldRef.current
    if (!sel || sel.kind === 'tie' || !bar || !w) return
    const set = () => {
      bar.style.setProperty('--k', canvasRef.current?.style.getPropertyValue('--k') || '1')
      keepOnScreen(bar)
    }
    set()
    const mo = new MutationObserver(set)
    mo.observe(w, { attributes: true, attributeFilter: ['style'] })
    const resize = new ResizeObserver(set)
    resize.observe(bar)
    w.addEventListener('transitionend', set)
    addEventListener('resize', set)
    return () => { mo.disconnect(); resize.disconnect(); w.removeEventListener('transitionend', set); removeEventListener('resize', set) }
  }, [sel, barRef, worldRef, canvasRef])
  // The line was chosen from the keyboard: the focus comes into the bar, also when its file came after the choice.
  useEffect(() => { if (sel?.opener) barRef.current?.querySelector<HTMLButtonElement>('[role=combobox]')?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, as the bar comes
  if (!sel || !(selEdges.length > 0 || selUnion)) return null
  return (
    <div ref={barRef} className="float linkbar" style={{ left: sel.ax, top: sel.ay }} onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {selEdges.length > 0 && (
        <>
          <Select size="quiet" aria-label={t('Relationship')} value={parentKind} onChange={(kind) => patchSelected({ kind })} options={[...(!parentKind ? [{ value: '', label: t('Relationship'), disabled: true }] : []), { value: 'birth', label: t('birth_masculine') }, { value: 'adopted', label: t('adopted_masculine') }, { value: 'foster', label: t('foster') }, { value: 'step', label: t('step') }]} />
          {selEdges.length > 1 && <span className="linkbar-count">{t('Selected')}: {selEdges.length}</span>}
        </>
      )}
      {selUnion && (
        <>
          <Select size="quiet" aria-label={t('Relationship')} value={selUnion.union.kind} onChange={(kind) => patchSelected({ kind })} options={[{ value: 'marriage', label: t('marriage') }, { value: 'civil', label: t('civil union') }]} />
          <Select size="quiet" aria-label={t('Union status')} value={unionEnd(selUnion.union)} onChange={(endKind) => patchSelected(endKind ? { endKind, ...(selUnion.union.endDate ? {} : { endDate: '?' }) } : { endKind: '', endDate: '' })} options={[{ value: '', label: t('No end') }, { value: 'separated', label: t('separated') }, { value: 'divorced', label: t('divorced') }, { value: 'widowed', label: t('widowed') }]} />
        </>
      )}
      {tiePair && layers.markers && layers.ties && <TieAddButton a={tiePair[0]} b={tiePair[1]} />}
      <Button variant="bare" className="linkbar-del" title={t('Remove relation (Delete)')} aria-label={t('Remove relation')} onClick={removeSelected}><ActionIcon action="delete" size={14} /></Button>
    </div>
  )
}
