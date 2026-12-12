// What the family overview shows, as plain numbers: a histogram of years, generations, the coming dates by month, ranked
// places and surnames. Everything is read from the cards; nothing is stored. Pure functions, so they are tested alone.
import { comingDays, type ComingDay } from './family-dates'
import { placesInUse } from './places'
import type { Graph, Person } from './types'

const DAY = 86_400_000
const shown = (p: Person) => !p.hidden

/** A year that can be a year of birth or death: three or four digits, nothing the cards cannot mean. */
const sane = (y: number | null): y is number => y !== null && Number.isInteger(y) && y >= 100 && y <= 2999

export interface YearBin { from: number; to: number; ids: string[] }
export interface YearBins { step: number; bins: YearBin[]; dated: number; undated: number }

/**
 * People by the year of their birth or death, in equal steps (a decade; wider when the family spans more than 36 steps, so
 * that 1,000 people still read as one shape). Every step between the first and the last is present, empty ones too: a
 * gap in the years is part of the picture. A year written as approximate or as part of a date counts as that year.
 */
export function yearBins(graph: Graph, kind: 'birth' | 'death'): YearBins {
  const at = (p: Person) => (kind === 'birth' ? p.birthYear : p.deathYear)
  const people = graph.persons.filter(shown)
  const dated = people.filter((p) => sane(at(p)))
  if (!dated.length) return { step: 10, bins: [], dated: 0, undated: people.length }
  const years = dated.map((p) => at(p) as number)
  const lo = Math.min(...years), hi = Math.max(...years)
  let step = 10
  for (const next of [25, 50, 100, 200]) { if (Math.floor(hi / step) - Math.floor(lo / step) + 1 > 36) step = next }
  const first = Math.floor(lo / step) * step
  const count = Math.floor(hi / step) - Math.floor(lo / step) + 1
  const bins: YearBin[] = Array.from({ length: count }, (_, i) => ({ from: first + i * step, to: first + (i + 1) * step - 1, ids: [] }))
  for (const p of dated) bins[Math.floor(((at(p) as number) - first) / step)].ids.push(p.id)
  return { step, bins, dated: dated.length, undated: people.length - dated.length }
}

/** How many people stand in each generation, the oldest first (a person is one generation below their latest parent). */
export function generationCounts(graph: Graph): number[] {
  const parents = new Map<string, string[]>()
  for (const l of graph.parentChild) parents.set(l.childId, [...(parents.get(l.childId) ?? []), l.parentId])
  const depth = new Map<string, number>()
  const down = (id: string, path: Set<string>): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    if (path.has(id)) return 1
    path.add(id)
    const d = 1 + Math.max(0, ...(parents.get(id) ?? []).map((p) => down(p, path)))
    path.delete(id)
    depth.set(id, d)
    return d
  }
  const counts: number[] = []
  for (const p of graph.persons) { const d = down(p.id, new Set()); counts[d - 1] = (counts[d - 1] ?? 0) + 1 }
  return Array.from(counts, (c) => c ?? 0)
}

export interface Ranked { name: string; count: number }

/** The most common values, by the number of people they are written on (one person counts once for a value). */
export function topSurnames(graph: Graph, limit = 5): Ranked[] {
  const seen = new Map<string, Set<string>>()
  for (const p of graph.persons.filter(shown)) for (const n of [p.surname, p.maidenName]) {
    const name = n.trim()
    if (name) seen.set(name, (seen.get(name) ?? new Set()).add(p.id))
  }
  return [...seen].map(([name, ids]) => ({ name, count: ids.size })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit)
}

/** The places the cards name, by the number of people each is about. */
export function topPlaces(graph: Graph, limit = 6): Ranked[] {
  return placesInUse(graph).map((u) => ({ name: u.text, count: u.people.length })).slice(0, limit)
}

/** The day an upcoming date falls on, as a UTC midnight. */
export const dayOf = (d: ComingDay, today: Date) => Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) + d.daysAway * DAY

/** The dates of the next year, soonest first. */
export const upcomingYear = (graph: Graph, today = new Date()): ComingDay[] => comingDays(graph, today, 365)

export interface MonthCount { year: number; month: number; count: number }
/** The twelve months from this one, with how many dates each holds (a heat strip). */
export function monthCounts(days: ComingDay[], today = new Date()): MonthCount[] {
  const out: MonthCount[] = Array.from({ length: 12 }, (_, i) => {
    const at = new Date(Date.UTC(today.getFullYear(), today.getMonth() + i, 1))
    return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, count: 0 }
  })
  for (const d of days) {
    const at = new Date(dayOf(d, today))
    const slot = out.find((m) => m.year === at.getUTCFullYear() && m.month === at.getUTCMonth() + 1)
    if (slot) slot.count++
  }
  return out
}

/** The dates that fall in one month of the strip. */
export const inMonth = (days: ComingDay[], m: { year: number; month: number }, today = new Date()) => days.filter((d) => {
  const at = new Date(dayOf(d, today))
  return at.getUTCFullYear() === m.year && at.getUTCMonth() + 1 === m.month
})
