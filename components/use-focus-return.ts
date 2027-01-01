// Closing a panel puts the keyboard back where it was. Split from family-app.tsx.
import { useEffect, useRef } from 'react'

/**
 * Closing a panel puts the keyboard back where it was, not at the top of the page. `otherwise` is where it goes when what
 * had it before is gone (a panel opened by a search or by its address).
 */
export function useFocusReturn(open: boolean, otherwise?: () => void) {
  const from = useRef<HTMLElement | null>(null)
  const was = useRef(open)
  useEffect(() => {
    if (open === was.current) return
    was.current = open
    if (open) { from.current = document.activeElement as HTMLElement | null; return }
    const back = from.current
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true })
      else otherwise?.()
    })
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
}
