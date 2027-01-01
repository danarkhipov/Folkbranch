'use client'
import { useRef, useState } from 'react'

/** Drawn inside an opening window: notes what had the focus, before anything in the window takes it. */
function Opener({ note }: { note: (el: Element | null) => void }) {
  useState(() => { if (typeof document !== 'undefined') note(document.activeElement) })
  return null
}

/**
 * Closing a window puts the keyboard back where it was. Radix returns it to its own trigger, and most of the app's windows
 * have none (a button elsewhere opens them), so the focus fell to the page. Put `marker` inside the content and
 * `onCloseAutoFocus` on it; a caller's own handler comes first and may take the focus somewhere else.
 */
export function useReturnFocus(own?: (e: Event) => void) {
  const from = useRef<Element | null>(null)
  return {
    marker: <Opener note={(el) => { from.current = el }} />,
    onCloseAutoFocus: (e: Event) => {
      own?.(e)
      const back = from.current
      if (e.defaultPrevented || !(back instanceof HTMLElement) || !back.isConnected || back === document.body) return
      e.preventDefault()
      back.focus({ preventScroll: true })
    },
  }
}
