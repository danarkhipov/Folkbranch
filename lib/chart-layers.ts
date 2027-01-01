// What the chart shows on and around each card, chosen by the viewer as layers, the way the map keeps its own
// (lib/map/map-layers.ts): genogram markers and which categories of them, the legend for them, and the card's own parts
// that can be left out (portraits, years, kinship words). A preference of this device, remembered in this browser,
// not of the archive. Privacy is not decided here: what a reader may not see never reaches the page.
import { createContext, useContext, useSyncExternalStore } from 'react'
import type { tieLegendOf } from './graph/ties'
import { readStored, storedValue } from './util/stored'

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
  /** Span of known birth years in each row. */
  rowYears: boolean
  /** Marker categories left out, by id (`custom` for the archive's own); the relationship lines are one switch. */
  hidden: string[]
}

export const DEFAULT_CHART_LAYERS: ChartLayers = { markers: true, ties: true, photos: true, dates: true, kinship: true, rowYears: false, hidden: [] }

/** What was saved, read back safely: anything unknown or damaged falls back to the default for that part. */
export function parseChartLayers(raw: string | null): ChartLayers {
  let j: Partial<ChartLayers> = {}
  try { j = raw ? JSON.parse(raw) : {} } catch { /* a damaged value is the default */ }
  if (!j || typeof j !== 'object') j = {}
  const flag = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
  return {
    markers: flag(j.markers, true), ties: flag(j.ties, true), photos: flag(j.photos, true), dates: flag(j.dates, true), kinship: flag(j.kinship, true), rowYears: flag(j.rowYears, false),
    // `tie:<category>` rows were kept by an earlier build for the per-category list; that list is gone.
    hidden: Array.isArray(j.hidden) ? [...new Set(j.hidden.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 60 && !x.startsWith('tie:')))].slice(0, 100) : [],
  }
}

/**
 * Categories that markers left when the catalogue grew to 13 of them: kinkeeper and peacemaker went from roles to bonds,
 * clergy and change of faith from identity to faith, LGBTQ+ and transgender from identity to gender. Whoever had a
 * category switched off had these switched off with it, and they must not come back on a chart or a printout. The layers
 * work by category, so the new one is switched off whole; its switch turns it on again.
 */
const MOVED_FROM: Record<string, string[]> = { roles: ['bonds'], identity: ['faith', 'gender'] }
/** What an earlier version saved, in today's categories. */
export function migrateChartLayers(raw: string | null): ChartLayers {
  const old = parseChartLayers(raw)
  return { ...old, hidden: [...new Set(old.hidden.flatMap((c) => [c, ...(MOVED_FROM[c] ?? [])]))] }
}

// The key's number is the catalogue's grouping: a new grouping takes a new key and carries the old choice over.
const KEY = 'folkbranch.chart.layers.2', OLD_KEY = 'folkbranch.chart.layers'
const stored = storedValue(KEY, (raw) => (raw === null ? migrateChartLayers(readStored(OLD_KEY)) : parseChartLayers(raw)))
/** Changes some layers and tells every listener; kept in this browser when it lets us. */
export const setChartLayers = (patch: Partial<ChartLayers>) => stored.set(parseChartLayers(JSON.stringify({ ...stored.get(), ...patch })))
export const resetChartLayers = () => setChartLayers(DEFAULT_CHART_LAYERS)
/** Whether anything differs from the default, for the button to say so. */
export const chartLayersChanged = (l: ChartLayers) => JSON.stringify(l) !== JSON.stringify(DEFAULT_CHART_LAYERS)
/** Whether markers of this category are drawn on the chart. */
export const categoryShown = (l: ChartLayers, category: string) => l.markers && !l.hidden.includes(category)

export const useChartLayers = () => useSyncExternalStore(stored.subscribe, stored.get, () => DEFAULT_CHART_LAYERS)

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

/** One choice for the fan, timeline and printed chart, scoped to the open archive. */
export const ViewPrivacy = createContext<readonly [boolean, (hide: boolean) => void]>([true, () => {}])
export const useHideLiving = () => useContext(ViewPrivacy)
