'use client'
// The window where the owner chooses how the chart looks (components/look-window.tsx): opened from the chart's bar and from
// Settings, so whether it is open is kept here, apart from both.
import { CHART_LOOK } from '@/lib/release-flags'
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { closeFloats } from '@/lib/floats'
import { useExclusivePanel } from '@/lib/panel-surface'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'

const LookWindow = CHART_LOOK ? lazyPart(() => import('./look-window').then((m) => m.LookWindow), { rank: 16, name: 'look', frame: FRAMES.look }) : null

let open = false
const listeners = new Set<() => void>()
export function openLook(next = true) {
  open = next
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useLookOpen = () => useSyncExternalStore(subscribe, () => open, () => false)

export function LookHost() {
  const shown = useLookOpen()
  useLayoutEffect(() => { closeFloats() }, [shown])
  useExclusivePanel('look', 'bottom', 'window', shown, () => openLook(false))
  return shown && LookWindow ? <LookWindow onClose={() => openLook(false)} /> : null
}
