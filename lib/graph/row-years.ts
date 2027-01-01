import type { Person } from '../types'
import type { Layout } from './layout-types'
import { AVATAR_CY, cardHeight } from './metrics'

/** Rows follow the graph, not a fixed time scale. Only people actually drawn may contribute a date. */
export function birthRanges(cards: Layout['cards'], people: Map<string, Person>, print = false) {
  const rows = new Map<number, { first: number; last: number; height: number }>()
  for (const { id, y } of cards.values()) {
    const p = people.get(id)
    if (!p || p.hidden || !p.birthYear) continue
    // Only paper needs the caption height to keep a row together at page breaks.
    const height = print ? cardHeight(p, true) : 0
    const row = rows.get(y)
    if (!row) rows.set(y, { first: p.birthYear, last: p.birthYear, height })
    else {
      row.height = Math.max(row.height, height)
      row.first = Math.min(row.first, p.birthYear)
      row.last = Math.max(row.last, p.birthYear)
    }
  }
  return [...rows].sort(([a], [b]) => a - b).map(([y, { first, last, height }]) => ({
    y, center: y + AVATAR_CY, height, text: first === last ? String(first) : `${first}–${last}`,
  }))
}

/** Reserve the gutter before sizing paper, so the preview and all file formats use the same coordinates. */
export function withBirthRanges(layout: Layout, persons: Map<string, Person>): Layout {
  const rows = birthRanges(layout.cards, persons, true)
  if (!rows.length) return layout
  const { bounds } = layout
  const rowYears = rows.map(({ y, center, height, text }) => ({ x: bounds.x - 66, y: center, top: y, bottom: y + height, text }))
  return {
    ...layout, bounds: { ...bounds, x: bounds.x - 128, w: bounds.w + 128 },
    rowYears,
  }
}

/** Keep every other label as space runs out, then every fourth, etc. A row needs room
 * on both sides among those still present at its level, even with uneven generations. */
export function yearLabelGap(rows: { y: number }[], i: number) {
  if (!i) return 0 // the first label always stays
  const step = i & -i
  return Math.min(rows[i].y - rows[i - step].y, (rows[i + step]?.y ?? Infinity) - rows[i].y)
}
