'use client'
// What an open person card leaves to the rest of the app: how far the main bar narrows, whether the card has to start
// under it, and whether the legend still fits between a side sheet and the rail.
import { startTransition, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { SHELL_ID, appWidth } from '@/lib/app-box'
import { followCard } from '@/lib/follow-card'
import { setLegendOpen } from '@/lib/legend-open'

export type Side = 'history' | 'review' | 'assistant' | null

/** The width of each side sheet from the window's edge, with its margin: where the chart starts beside it. */
export const sideRoom = (side: Side) => (side === 'history' ? 440 : side === 'review' ? 408 : 12)

type BarMode = 'full' | 'no-name' | 'compact'
let mode: BarMode = 'full'
const listeners = new Set<() => void>()
const setMode = (next: BarMode) => { if (next !== mode) { mode = next; listeners.forEach((l) => l()) } }
/** How much the main bar shows. Read by the bar alone: the app around it is not drawn again for it while a card opens. */
export const useBarMode = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => mode, () => 'full' as const)

/**
 * The bar is judged as the card is drawn (lib/follow-card.ts), so both are in their places in the same frame. `changed` names
 * what may change the bar itself. `width`, the card's, comes a render later: only the legend asks for it.
 */
export function useBarRoom(changed: readonly unknown[]) {
  // When the card leaves too little room, the family name goes first and the labels last.
  const nav = useRef<HTMLElement>(null)
  const barFull = useRef(720)
  const barName = useRef(90)
  const [cardWidth, setCardWidth] = useState(0)
  const barMode = useBarMode()
  // Where even the narrowed bar cannot stand beside the card (the docked chat took the width), the card starts under it.
  // Judged on the bar as it is drawn, so the card never jumps down and back.
  const judge = useRef(() => {
    const bar = nav.current, width = document.querySelector<HTMLElement>('aside.panel')?.offsetWidth ?? 0
    document.getElementById(SHELL_ID)?.toggleAttribute('data-card-under-bar', !!width && !!bar && !bar.style.width && bar.offsetLeft + bar.offsetWidth + 8 > appWidth() - width - 12)
  })
  useLayoutEffect(() => { judge.current() }, [barMode])
  useLayoutEffect(() => {
    let card: HTMLElement | null = null
    const measure = () => {
      const bar = nav.current
      if (bar && !bar.classList.contains('compact') && !bar.classList.contains('no-name') && !bar.classList.contains('folded') && !bar.style.width) {
        barFull.current = bar.offsetWidth
        barName.current = (bar.querySelector<HTMLElement>('.family-name')?.offsetWidth ?? 90) + 30 // the name, its divider, tighter buttons
      }
      const width = card?.offsetWidth ?? 0
      const room = appWidth() - width - 32
      const next = room >= barFull.current ? 'full' : room >= barFull.current - barName.current ? 'no-name' : 'compact'
      // A bar about to change is judged once it is drawn anew.
      if (next === mode) judge.current()
      setMode(next)
      startTransition(() => setCardWidth(width))
    }
    const seen = new ResizeObserver(measure)
    // The bar grows with the text size too. Read in the next frame: its own mode changes its size, inside the same delivery otherwise.
    let later = 0
    const grown = new ResizeObserver(() => { cancelAnimationFrame(later); later = requestAnimationFrame(measure) })
    if (nav.current) grown.observe(nav.current)
    // The docked chat narrows the app without the window changing.
    const shell = document.getElementById(SHELL_ID)
    if (shell) seen.observe(shell)
    const stop = followCard((now) => { card = now; measure() })
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(later); stop(); seen.disconnect(); grown.disconnect(); window.removeEventListener('resize', measure) }
  }, changed) // eslint-disable-line react-hooks/exhaustive-deps
  return { nav, cardWidth }
}

/** The rail with its margins, and the legend's own width: what has to be left of a side sheet and a card for both. */
const RAIL = 68, LEGEND = 280

/** A side sheet, a card and the legend do not all fit a tablet: whichever was asked for last stays. */
export function useLegendRoom({ shown, side, cardWidth, closeSide }: { shown: boolean; side: Side; cardWidth: number; closeSide: () => void }) {
  const before = useRef(shown)
  useEffect(() => {
    const asked = shown && !before.current
    before.current = shown
    if (!shown || window.innerWidth <= 640 || (side !== 'history' && side !== 'review')) return
    if (appWidth() - sideRoom(side) - (cardWidth ? cardWidth + 12 : 0) - RAIL >= LEGEND) return
    if (asked) closeSide()
    else { setLegendOpen('chart', false); setLegendOpen('map', false) }
  }, [shown, side, cardWidth]) // eslint-disable-line react-hooks/exhaustive-deps
}
