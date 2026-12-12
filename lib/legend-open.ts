// Whether the legend is open, for the chart and the map each: the button on the right rail changes it, the panel
// beside the rail reads it. A choice of this device, kept in this browser. It starts closed.
// Also here: which tab of the legend was last open.
import { useSyncExternalStore } from 'react'

export type LegendView = 'chart' | 'map'
const KEY = 'folkbranch.legend.open'
const listeners = new Set<() => void>()
let current: Record<LegendView, boolean> | null = null
const read = () => {
  if (!current) {
    current = { chart: false, map: false }
    try { const j = JSON.parse(localStorage.getItem(KEY) ?? '{}'); current = { chart: j?.chart === true, map: j?.map === true } } catch { /* private window */ }
  }
  return current
}
const CLOSED = { chart: false, map: false }
export function setLegendOpen(view: LegendView, on: boolean) {
  if (read()[view] === on) return
  current = { ...read(), [view]: on }
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* kept for this page */ }
  for (const l of listeners) l()
}
export const useLegendOpen = (view: LegendView) => useSyncExternalStore(
  (l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => read()[view], () => CLOSED[view])

// The tab a person last chose in the legend, for the chart and the map each, kept in this browser like the open state.
// Until they choose one, the view says which tab to start on.
export type LegendTab = 'symbols' | 'markers'
const TAB_KEY = 'folkbranch.legend.tab'
const tabListeners = new Set<() => void>()
let chosen: Record<LegendView, LegendTab | null> | null = null
const readTabs = () => {
  if (!chosen) {
    chosen = { chart: null, map: null }
    try {
      const j = JSON.parse(localStorage.getItem(TAB_KEY) ?? '{}')
      const ok = (v: unknown): LegendTab | null => (v === 'symbols' || v === 'markers' ? v : null)
      chosen = { chart: ok(j?.chart), map: ok(j?.map) }
    } catch { /* private window */ }
  }
  return chosen
}
const NO_TAB = { chart: null, map: null }
export function setLegendTab(view: LegendView, tab: LegendTab) {
  if (readTabs()[view] === tab) return
  chosen = { ...readTabs(), [view]: tab }
  try { localStorage.setItem(TAB_KEY, JSON.stringify(chosen)) } catch { /* kept for this page */ }
  for (const l of tabListeners) l()
}
/** The tab the person chose last, or `start` when they never did. */
export const useLegendTab = (view: LegendView, start: LegendTab): LegendTab => useSyncExternalStore(
  (l) => { tabListeners.add(l); return () => { tabListeners.delete(l) } }, () => readTabs()[view] ?? start, () => NO_TAB[view] ?? start)
