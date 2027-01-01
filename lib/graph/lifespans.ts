import { hiddenInView } from './view-privacy'
import type { Person } from '../types'

/** Only draw the span when its two ends are known. The horizontal scale stays fixed during search. */
export function lifespanRows(people: Person[], hideLiving = false) {
  const rows = people.flatMap(person => {
    const { birthYear, deathYear } = person
    if (hiddenInView(person, hideLiving) || (!birthYear && !deathYear)) return []
    const start = birthYear || deathYear!
    return [{ person, start, end: deathYear && deathYear >= start ? deathYear : start }]
  }).sort((a, b) => a.start - b.start || a.end - b.end)
  const from = rows[0]?.start ?? 0
  const to = rows.reduce((year, row) => Math.max(year, row.end), from)
  const target = Math.max(1, (to - from) / 4)
  const unit = 10 ** Math.floor(Math.log10(target))
  const step = [1, 2, 5, 10].find(n => n * unit >= target)! * unit
  const first = Math.floor(from / step) * step
  const ticks = Array.from({ length: Math.max(2, Math.ceil((to - first) / step) + 1) }, (_, i) => first + i * step)
  const percent = (year: number) => (year - first) * 100 / (ticks.at(-1)! - first)
  return { rows, ticks, percent }
}
