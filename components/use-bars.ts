'use client'
// The control panels: hidden or shown, on this device. Split from family-app.tsx.
import { useState } from 'react'
import { readStored, writeStored } from '@/lib/util/stored'

export function useBarsHidden(onHide: () => void) {
  // Nothing of the bars is drawn before the data comes, so reading this here cannot differ from the server's page.
  const [hidden, setHidden] = useState(() => readStored('bars-hidden') === '1')
  const hide = (next: boolean) => {
    setHidden(next)
    if (next) onHide()
    writeStored('bars-hidden', next ? '1' : '0')
    // The button just pressed is going away: the keyboard moves to the one that brings it back.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(next ? '.show-bars' : '.hide-bars')?.focus({ preventScroll: true }))
  }
  return [hidden, hide] as const
}
