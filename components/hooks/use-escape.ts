// The Escape key, heard while a screen is open: one place for the "nothing opened over it" guard that many panels need.
import { useEffect, useRef } from 'react'

export interface EscapeOptions {
  /** Listen only while true (default true). */
  enabled?: boolean
  /** Where the key is heard (default the window). */
  on?: 'window' | 'document'
  /** Heard before the page's own handlers (default false). */
  capture?: boolean
  /** Skip a key press something else already used (a dialog that closed on it has called preventDefault). */
  ignoreHandled?: boolean
  /** A CSS selector: skip while anything matching it is in the page (a dialog or a menu opened over this panel). */
  unlessOpen?: string
}

/** Calls `onEscape` for each Escape press; the latest function is called, so it need not be memoized. */
export function useEscape(onEscape: (e: KeyboardEvent) => void, { enabled = true, on = 'window', capture = false, ignoreHandled = false, unlessOpen }: EscapeOptions = {}) {
  const latest = useRef(onEscape)
  useEffect(() => { latest.current = onEscape })
  useEffect(() => {
    if (!enabled) return
    const target: Window | Document = on === 'document' ? document : window
    const key = (e: Event) => {
      const ev = e as KeyboardEvent
      if (ev.key !== 'Escape' || (ignoreHandled && ev.defaultPrevented) || (unlessOpen && document.querySelector(unlessOpen))) return
      latest.current(ev)
    }
    target.addEventListener('keydown', key, capture)
    return () => target.removeEventListener('keydown', key, capture)
  }, [enabled, on, capture, ignoreHandled, unlessOpen])
}
