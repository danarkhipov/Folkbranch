'use client'
// Where the card of two people stands, and the keyboard going into it and back. Split from link-panel.tsx.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { appHeight, appLeft, appRight, appWidth, inApp } from '@/lib/app-box'
import { useEscape } from '@/components/hooks/use-escape'
import type { Float } from '@/lib/floats'

export function useLinkPanelPlace(a: string, float: Float, onClose: () => void) {
  const root = useRef<HTMLDivElement>(null)
  const before = useRef<Element | null>(null)

  // Focus goes into the card, and comes back to the chart when it closes.
  useEffect(() => {
    before.current = document.activeElement
    return () => {
      // Closed by a press elsewhere or by another floating thing: the focus stays where the reader went.
      if (float.dismissed) return
      const back = before.current instanceof HTMLElement && before.current.isConnected && before.current !== document.body ? before.current : document.querySelector<HTMLElement>(`.pcard[data-person="${CSS.escape(a)}"] .card-main`)
      back?.focus({ preventScroll: true })
    }
  }, [a, float])
  useEscape((e) => { e.preventDefault(); onClose() }, { ignoreHandled: true, unlessOpen: '[role=dialog][data-state=open], [data-radix-popper-content-wrapper]' })

  // The card stands in the free gap between the open panels, above the bottom bar, as the notice at the foot does: it never covers a sidebar.
  const [placed, setPlaced] = useState(false)
  // The card scrolls inside itself: the foot fades while there is more below, so a cut-off row reads as continuing.
  const body = useRef<HTMLDivElement>(null)
  const markMore = () => { const el = body.current; if (el) el.toggleAttribute('data-more', el.scrollTop + el.clientHeight < el.scrollHeight - 2) }
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const run = () => {
      let left = 12, right = 12
      for (const side of document.querySelectorAll<HTMLElement>('aside.panel, aside.side-sheet')) {
        if (side.hidden) continue
        const r = side.getBoundingClientRect()
        if (r.width < 40 || r.height < 40 || r.top > appHeight() - 60) continue
        if (r.left + r.width / 2 < appLeft() + appWidth() / 2) left = Math.max(left, Math.round(inApp(r.right)) + 12)
        else right = Math.max(right, Math.round(appRight() - r.left) + 12)
      }
      el.style.setProperty('--toast-l', `${left}px`)
      el.style.setProperty('--toast-r', `${right}px`)
      // A notice already standing at the foot (an Undo still to come) stays reachable: the card stands above it.
      const toast = document.querySelector<HTMLElement>('.toast')
      el.style.setProperty('--lp-lift', toast ? `${toast.offsetHeight + 8}px` : '0px')
      markMore()
      setPlaced(true)
    }
    run()
    addEventListener('resize', run)
    // The panels may still be sliding in, and a notice may come and go.
    const timer = setInterval(run, 250)
    return () => { removeEventListener('resize', run); clearInterval(timer) }
  }, [])
  useEffect(() => { if (placed) root.current?.focus({ preventScroll: true }) }, [placed])

  return { root, body, placed, markMore }
}
