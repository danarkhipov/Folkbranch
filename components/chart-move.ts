'use client'
import { useEffect, useRef, useState } from 'react'
import { lastDrag, rememberDrag } from '@/lib/view-undo'
import { hideToast, showToast } from './ui/toast'
import type { ChartScope } from './chart-scope'
import { useApp } from '@/lib/client'
import type { Layout } from '@/lib/graph/layout'

/** Moving a card sideways by its caption. A press becomes a move only after a few pixels, so a click still opens the card. */
export function useCardMove(layout: Layout, scope: ChartScope, zoom: () => number, panBy: (dx: number, dy: number) => void) {
  const app = useApp()
  const { t } = app
  const [moving, setMoving] = useState<{ id: string; dx: number } | null>(null)
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => () => pending.current?.(), [])
  const startMove = (e: React.PointerEvent, id: string) => {
    if (!app.canEdit || e.button || !e.isPrimary) return
    const pointer = e.pointerId
    const from = e.clientX, fromY = e.clientY
    const direct = e.pointerType === 'touch' || e.pointerType === 'pen'
    if (e.pointerType === 'pen') e.preventDefault()
    let active = false, panning = false
    let x = from, y = fromY
    const hold = direct ? window.setTimeout(() => {
      active = true
      setMoving({ id, dx: 0 })
      navigator.vibrate?.(20)
    }, 350) : undefined
    // D3 owns touchstart/end and pinch. Keep single-finger motion from it until a swipe wins.
    const guard = (ev: TouchEvent) => {
      if (!panning && ev.touches.length === 1) ev.stopPropagation()
    }
    const context = (ev: Event) => { ev.preventDefault(); ev.stopPropagation() }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      if (direct && !active) {
        if (!panning && Math.hypot(ev.clientX - from, ev.clientY - fromY) <= 8) return
        clearTimeout(hold)
        panning = true
        if (ev.pointerType === 'pen') panBy(ev.clientX - x, ev.clientY - y)
        x = ev.clientX
        y = ev.clientY
        return
      }
      if (!active && Math.hypot(ev.clientX - from, ev.clientY - fromY) < 6) return
      active = true
      setMoving({ id, dx: (ev.clientX - from) / zoom() })
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      pending.current = null
      clearTimeout(hold)
      window.removeEventListener('blur', abort)
      window.removeEventListener('touchmove', guard, true)
      window.removeEventListener('contextmenu', context, true)
      window.removeEventListener('pointerdown', cancel, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (!active && !panning) return
      setMoving(null)
      if (ev.type !== 'pointerup') return
      // The click that follows this release must not open the card.
      const swallow = (c: Event) => {
        if ((c.target as Element).closest?.('.canvas')) { c.stopPropagation(); c.preventDefault() }
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 200)
      if (panning || (direct && Math.abs(ev.clientX - from) <= 8)) return
      const card = layout.cards.get(id)
      if (!card) return
      // Spouses share one block. A second pin on the other spouse would be ignored by layout.
      const pinId = card.pinId ?? id
      const anchor = layout.cards.get(pinId)!
      const dx = (ev.clientX - from) / zoom()
      if (!dx) return
      const { pin, pins, previewUndo } = scope
      const { undoEntry, notify } = app
      const saved = pin(pinId, anchor.x + dx)
      let taken = false
      const undo = async () => {
        if (taken) return
        taken = true
        hideToast('chart-move')
        const finish = previewUndo(pins)
        try {
          const entry = await saved
          if (entry) await undoEntry(entry)
          else await pin(pinId, pins[pinId] ?? null)
        } catch (err) {
          notify(`${t('Could not save')}: ${(err as Error).message}`)
        } finally {
          if (lastDrag() === undo) rememberDrag(undefined)
          finish()
        }
      }
      rememberDrag(undo)
      showToast({ id: 'chart-move', variant: 'undo', text: t('The card moved. The family links did not change'), actions: [{ label: t('Undo'), run: () => void undo() }] })
      void saved.catch((err: Error) => {
        if (lastDrag() === undo) {
          rememberDrag(undefined)
          hideToast('chart-move')
        }
        if (!taken) notify(`${t('Could not save')}: ${err.message}`)
      })
    }
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) up(e.nativeEvent)
    }
    const abort = () => up(e.nativeEvent)
    pending.current = abort
    window.addEventListener('blur', abort)
    if (direct) {
      window.addEventListener('touchmove', guard, true)
      window.addEventListener('contextmenu', context, true)
    }
    window.addEventListener('pointerdown', cancel, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  return { moving, startMove }
}
