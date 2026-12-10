'use client'
// Where the legend panel stands: its distance from the right edge, published by the right rail (ViewTools) and read by the
// panel itself. It is not a variable on the page's root: a change there restyles every card of the chart, and the rail
// moves whenever a person's card opens.
import { useSyncExternalStore } from 'react'

const FALLBACK = 72
let right = FALLBACK
const listeners = new Set<() => void>()

export function setLegendRight(next: number | null) {
  const value = next ?? FALLBACK
  if (value === right) return
  right = value
  for (const l of listeners) l()
}

export function useLegendRight() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => right, () => FALLBACK)
}
