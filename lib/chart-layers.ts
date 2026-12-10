// What the chart shows on and around each card, chosen by the viewer as layers, the way the map keeps its own
// (lib/map-layers.ts): genogram markers and which categories of them, the legend for them, and the card's own parts
// that can be left out (portraits, years, kinship words). A preference of this device, remembered in this browser,
// not of the archive. Privacy is not decided here: what a reader may not see never reaches the page.
import { useSyncExternalStore } from 'react'
import type { tieLegendOf } from './graph/ties'

export interface ChartLayers {
  /** Genogram markers beside each portrait. */
  markers: boolean
  ties: boolean
  /** Photos on the cards; off, a drawn portrait with the initials stands in. */
  photos: boolean
  /** Years of life under the name. */
  dates: boolean
  /** Kinship to the person in focus, and to you, under the name. */
  kinship: boolean
  /** Marker categories left out, by id (`custom` for the archive's own); the relationship lines are one switch. */
  hidden: string[]
}

export const DEFAULT_CHART_LAYERS: ChartLayers = { markers: true, ties: true, photos: true, dates: true, kinship: true, hidden: [] }
const KEY = 'folkbranch.chart.layers'
const listeners = new Set<() => void>()

/** What was saved, read back safely: anything unknown or damaged falls back to the default for that part. */
export function parseChartLayers(raw: string | null): ChartLayers {
  let j: Partial<ChartLayers> = {}
  try { j = raw ? JSON.parse(raw) : {} } catch { /* a damaged value is the default */ }
  if (!j || typeof j !== 'object') j = {}
  const flag = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
  return {
    markers: flag(j.markers, true), ties: flag(j.ties, true), photos: flag(j.photos, true), dates: flag(j.dates, true), kinship: flag(j.kinship, true),
    // `tie:<category>` rows were kept by an earlier build for the per-category list; that list is gone.
    hidden: Array.isArray(j.hidden) ? [...new Set(j.hidden.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 60 && !x.startsWith('tie:')))].slice(0, 100) : [],
  }
}

let current: ChartLayers | null = null
function read(): ChartLayers {
  if (!current) { try { current = parseChartLayers(localStorage.getItem(KEY)) } catch { current = DEFAULT_CHART_LAYERS } }
  return current
}
/** Changes some layers and tells every listener; kept in this browser when it lets us. */
export function setChartLayers(patch: Partial<ChartLayers>) {
  current = parseChartLayers(JSON.stringify({ ...read(), ...patch }))
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* private window: kept for this page only */ }
  for (const l of listeners) l()
}
export const resetChartLayers = () => setChartLayers(DEFAULT_CHART_LAYERS)
/** Whether anything differs from the default, for the button to say so. */
export const chartLayersChanged = (l: ChartLayers) => JSON.stringify(l) !== JSON.stringify(DEFAULT_CHART_LAYERS)
/** Whether markers of this category are drawn on the chart. */
export const categoryShown = (l: ChartLayers, category: string) => l.markers && !l.hidden.includes(category)

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const useChartLayers = () => useSyncExternalStore(subscribe, read, () => DEFAULT_CHART_LAYERS)

// The floating legend is a sibling of the canvas. Carry only the visible counts across, never the geometry or notes.
type TieLegend = ReturnType<typeof tieLegendOf>
const EMPTY_LEGEND: TieLegend = []
let visibleTies = EMPTY_LEGEND
const legendListeners = new Set<() => void>()
export function setVisibleTieLegend(rows: TieLegend = EMPTY_LEGEND) {
  if (rows.length === visibleTies.length && rows.every((r, i) => r.kind === visibleTies[i].kind && r.count === visibleTies[i].count && r.direction === visibleTies[i].direction)) return
  visibleTies = rows
  for (const l of legendListeners) l()
}
const subscribeLegend = (l: () => void) => { legendListeners.add(l); return () => { legendListeners.delete(l) } }
export const useVisibleTieLegend = () => useSyncExternalStore(subscribeLegend, () => visibleTies, () => EMPTY_LEGEND)
