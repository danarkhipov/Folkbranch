// Closing a panel puts the keyboard back where it was. Split from family-app.tsx.
import { useEffect, useRef } from 'react'

/** Closing a panel puts the keyboard back where it was, not at the top of the page. */
export function useFocusReturn(open: boolean) {
  const from = useRef<HTMLElement | null>(null)
  const was = useRef(open)
  useEffect(() => {
    if (open === was.current) return
    was.current = open
    if (open) { from.current = document.activeElement as HTMLElement | null; return }
    const back = from.current
    requestAnimationFrame(() => {
      if (back?.isConnected && (document.activeElement === document.body || !document.activeElement)) back.focus({ preventScroll: true })
    })
  }, [open])
}
