'use client'
// One panel open at a time on the app's frame: which side panel and which windows it has, what closes when another opens, and Escape.
import { useEffect, useLayoutEffect, useRef } from 'react'
import { closeFloats } from '@/lib/floats'
import { useExclusivePanel } from '@/lib/panel-surface'
import { useEscape } from './hooks/use-escape'
import { NARROW } from './use-assistant-switch'
import type { Panels } from './use-panels'

export function useOnePanel({ panels, focusId, mapOn, mapCard, vw }: { panels: Panels; focusId: string | null; mapOn: boolean; mapCard: boolean; vw: number }) {
  const { side, setSide, win, close, textOpen, quick, photo } = panels
  // A new panel puts the open one of its surface away (lib/panel-surface.ts). A window (search, settings, overview, print,
  // import) puts away every other panel; the chat, History and Review share the main bar's place; the legend the view's corner.
  useExclusivePanel('side', 'main', 'side', !!side, () => setSide(null))
  useExclusivePanel('search', 'main', 'window', win === 'search', () => close('search'))
  useExclusivePanel('settings', 'main', 'window', win === 'settings', () => close('settings'))
  useExclusivePanel('overview', 'bottom', 'window', win === 'overview', () => close('overview'))
  useExclusivePanel('print', 'bottom', 'window', win === 'print', () => close('print'))
  useExclusivePanel('import', 'main', 'window', win === 'import', () => close('import'))
  // A side panel, a person's card, a window or the other view opening puts away whatever floats (lib/floats.ts), also when
  // no press outside it said so (the keyboard). A layout effect: it runs before what mounts with the change can open.
  // A side panel closing (another panel took its place) is no reason to put away what opened with it: only the others are.
  const opens = [win, focusId, mapOn, mapCard, textOpen, !!quick, !!photo]
  const opensWas = useRef({ side, opens })
  useLayoutEffect(() => {
    const was = opensWas.current
    opensWas.current = { side, opens }
    if (!side && was.side && opens.every((v, k) => v === was.opens[k])) return
    closeFloats()
  }, [side, ...opens]) // eslint-disable-line react-hooks/exhaustive-deps
  // A narrow window holds one of a card and a side panel: choosing a person closes the panel.
  useEffect(() => { if (focusId && window.innerWidth < NARROW) setSide(null) }, [focusId, setSide])
  // Turned upright with both open: the card, with what is typed in it, stays.
  const narrow = vw < NARROW
  useEffect(() => { if (narrow && focusId && (!mapOn || mapCard)) setSide(null) }, [narrow]) // eslint-disable-line react-hooks/exhaustive-deps
  // Esc closes the side panel, unless something opened over it (a dialog, a menu) has its own use for the key.
  useEscape(() => {
    // The button that opened the panel takes the focus back when the focus was in the panel (or nowhere): Escape closes it and the keyboard goes on from there.
    const button = document.querySelector<HTMLElement>('[aria-expanded=true][aria-controls=side-review], [aria-expanded=true][aria-controls=side-history], [aria-expanded=true][aria-controls=assistant-panel]')
    const active = document.activeElement
    const lost = !active || active === document.body || !!active.closest('aside.side-sheet, aside.assistant')
    setSide((s) => (s === 'assistant' || s === 'history' || s === 'review' ? null : s))
    if (button && lost) requestAnimationFrame(() => button.focus({ preventScroll: true }))
  }, { ignoreHandled: true, unlessOpen: '[role=dialog], [role=menu], [role=listbox], [data-radix-popper-content-wrapper]' })
}
