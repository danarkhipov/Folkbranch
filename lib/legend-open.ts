// Whether the legend is open, for the chart and the map each: the button on the right rail changes it, the panel
// beside the rail reads it. A choice of this device, kept in this browser. It starts closed.
// Also here: which tab of the legend was last open.
import { useSyncExternalStore } from 'react'
import { storedValue } from './util/stored'

export type LegendView = 'chart' | 'map'
const CLOSED = { chart: false, map: false }
const open = storedValue('folkbranch.legend.open', (raw): Record<LegendView, boolean> => {
  try { const j = JSON.parse(raw ?? '{}'); return { chart: j?.chart === true, map: j?.map === true } } catch { return CLOSED }
})
export function setLegendOpen(view: LegendView, on: boolean) {
  if (open.get()[view] !== on) open.set({ ...open.get(), [view]: on })
}
export const useLegendOpen = (view: LegendView) => useSyncExternalStore(open.subscribe, () => open.get()[view], () => CLOSED[view])

// The tab a person last chose in the legend, for the chart and the map each, kept in this browser like the open state.
// Until they choose one, the view says which tab to start on.
export type LegendTab = 'symbols' | 'markers'
const NO_TAB = { chart: null, map: null }
const tabs = storedValue('folkbranch.legend.tab', (raw): Record<LegendView, LegendTab | null> => {
  const ok = (v: unknown): LegendTab | null => (v === 'symbols' || v === 'markers' ? v : null)
  try { const j = JSON.parse(raw ?? '{}'); return { chart: ok(j?.chart), map: ok(j?.map) } } catch { return NO_TAB }
})
export function setLegendTab(view: LegendView, tab: LegendTab) {
  if (tabs.get()[view] !== tab) tabs.set({ ...tabs.get(), [view]: tab })
}
/** The tab the person chose last, or `start` when they never did. */
export const useLegendTab = (view: LegendView, start: LegendTab): LegendTab => useSyncExternalStore(tabs.subscribe, () => tabs.get()[view] ?? start, () => NO_TAB[view] ?? start)
