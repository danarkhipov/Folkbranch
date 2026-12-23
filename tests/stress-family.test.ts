import { expect, it } from 'vitest'
import { chartLayout, layoutFamily, PITCH } from '../lib/graph/layout'
import { routeScore } from '../lib/graph/route-score'
import { stressFamily } from './stress-family'

// Orthogonal intersections of distinct family routes at 1c867354, seeds 1–50.
const prior = [
  1, 2, 7, 16, 14, 16, 56, 94, 301, 1646,
  1, 3, 15, 6, 21, 35, 36, 145, 238, 1190,
  3, 1, 1, 18, 23, 24, 57, 144, 248, 1898,
  1, 4, 7, 13, 10, 27, 56, 128, 398, 1704,
  2, 1, 9, 9, 14, 54, 40, 141, 334, 1033,
]

it.each(prior.map((limit, i) => [i + 1, limit]))('keeps every link and the crossing budget for pedigree %i', (seed, limit) => {
  const g = stressFamily(seed)
  const layout = layoutFamily(g)
  expect(routeScore(layout).crossings).toBeLessThanOrEqual(limit)
  expect([...layout.cards.keys()].sort()).toEqual(g.persons.map(p => p.id).sort())
  expect(layout.edges.flatMap(e => e.links.map(l => l.id)).sort()).toEqual(g.parentChild.map(l => l.id).sort())
  expect(layout.unions.map(u => u.id).sort()).toEqual(g.unions.map(u => u.id).sort())
  const card = (id: string) => layout.cards.get(id)!
  expect(g.parentChild.every(l => card(l.parentId).y < card(l.childId).y)).toBe(true)
  expect(g.unions.every(u => card(u.aId).y === card(u.bId).y && Math.abs(card(u.aId).x - card(u.bId).x) <= PITCH + 0.01)).toBe(true)
  for (const row of Map.groupBy(layout.cards.values(), c => c.y).values()) {
    row.sort((a,b) => a.x - b.x)
    expect(row.every((c,i) => !i || c.x-row[i-1].x >= PITCH - 0.01)).toBe(true)
  }
}, 15_000)

it('inserts a new child without changing the order of existing cards and honours a later drag', () => {
  const g = stressFamily(4)
  const before = chartLayout(g, false, {})
  const added = { ...g, persons: [...g.persons, { ...g.persons.at(-1)!, id: 'new' }],
    parentChild: [...g.parentChild, { ...g.parentChild[0], id: 'new-link', childId: 'new' }] }
  const after = chartLayout(added, false, {})
  expect(after.cards.get('new')!.y).toBeGreaterThan(after.cards.get('p0')!.y)
  expect([...after.cards.keys()].filter(k => k !== 'new')).toEqual([...before.cards.keys()])
  const x = before.bounds.x - 300
  expect(chartLayout(added, false, { p0: x }).cards.get('p0')!.x).toBeCloseTo(x)
})
