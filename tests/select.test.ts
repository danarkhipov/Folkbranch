import { lifespanRows } from '../lib/graph/lifespans'
import { AVATAR_CY } from '../lib/graph/metrics'
import { withBirthRanges, yearLabelGap } from '../lib/graph/row-years'
import { describe, expect, it } from 'vitest'
import { Family } from '../lib/kinship'
import { layoutFamily } from '../lib/graph/layout'
import { ancestorsOf, descendantsOf, hiddenByCollapse, peopleInScope, subgraph } from '../lib/graph/select'
import { buildGraph } from './layout-quality'

// Grandparents a+b, children c (married to d) and e; c+d have f (married to g), f+g have h. Cousins i and j share the grandparents a+b too.
const g = buildGraph(
  [['a', 'M'], ['b', 'F'], ['c', 'M'], ['d', 'F'], ['e', 'F'], ['f', 'M'], ['g', 'F'], ['h', 'M'], ['x', 'M']],
  [['a', 'c'], ['b', 'c'], ['a', 'e'], ['b', 'e'], ['c', 'f'], ['d', 'f'], ['f', 'h'], ['g', 'h']],
  [['a', 'b'], ['c', 'd'], ['f', 'g']],
)
const family = new Family(g)
const sorted = (s: Iterable<string>) => [...s].sort()

describe('parts of the family', () => {
  it('finds ancestors and descendants', () => {
    expect(sorted(ancestorsOf(family, 'h'))).toEqual(['a', 'b', 'c', 'd', 'f', 'g'])
    expect(sorted(descendantsOf(family, 'c'))).toEqual(['f', 'h'])
    expect(sorted(descendantsOf(family, 'h'))).toEqual([])
  })

  it('counts a shared ancestor once, and survives a loop in bad data', () => {
    const cousins = buildGraph([['a', 'M'], ['p', 'M'], ['q', 'F'], ['k', 'M']], [['a', 'p'], ['a', 'q'], ['p', 'k'], ['q', 'k']], [['p', 'q']])
    expect(sorted(ancestorsOf(new Family(cousins), 'k'))).toEqual(['a', 'p', 'q'])
    const loop = buildGraph([['l', 'M'], ['m', 'M']], [['l', 'm'], ['m', 'l']], [])
    expect(sorted(ancestorsOf(new Family(loop), 'l'))).toEqual(['m'])
  })

  it('descendants bring their partners, ancestors do not bring outsiders', () => {
    expect(sorted(peopleInScope(family, 'descendants', 'c'))).toEqual(['c', 'd', 'f', 'g', 'h'])
    expect(sorted(peopleInScope(family, 'ancestors', 'f'))).toEqual(['a', 'b', 'c', 'd', 'f'])
    expect(peopleInScope(family, 'near', 'x')).toEqual(new Set(['x']))
  })

  it('the hourglass keeps both lines, including partners, without adding side branches', () => {
    expect(sorted(peopleInScope(family, 'hourglass', 'c'))).toEqual(['a', 'b', 'c', 'd', 'f', 'g', 'h'])
  })

  it('collapsing hides descendants and those who married in, not the person or their partner', () => {
    expect(sorted(hiddenByCollapse(family, ['c']))).toEqual(['f', 'g', 'h'])
    expect(hiddenByCollapse(family, []).size).toBe(0)
  })

  it('collapsing keeps a partner who has a family of their own on the chart', () => {
    const inLaw = buildGraph([['c', 'M'], ['f', 'M'], ['g', 'F'], ['gp', 'M']], [['c', 'f'], ['gp', 'g']], [['f', 'g']])
    expect(sorted(hiddenByCollapse(new Family(inLaw), ['c']))).toEqual(['f'])
  })

  it('a part can be laid out on its own, with no links to anyone outside', () => {
    const part = subgraph(g, (id) => peopleInScope(family, 'descendants', 'c').has(id))
    expect(part.parentChild.every((l) => part.persons.some((p) => p.id === l.parentId))).toBe(true)
    const l = layoutFamily(part)
    expect(l.cards.size).toBe(5)
    expect(l.cards.has('a')).toBe(false)
  })
})

it('keeps row dates on the same generation after flipping and excludes hidden and off-chart years', () => {
  const sample = buildGraph([['a', 'M', 1882], ['b', 'F', 1886], ['c', 'F', 1909], ['d', 'U', 1912], ['e', 'U', 1915], ['f', 'U']], [['a', 'c'], ['b', 'c'], ['a', 'd'], ['a', 'e'], ['c', 'f']], [['a', 'b']])
  const people = new Map(sample.persons.map((p) => [p.id, { ...p, hidden: p.id === 'd' }]))
  const layout = layoutFamily(subgraph(sample, (id) => id !== 'e'), { rootsBelow: true, print: true })
  const printed = withBirthRanges(layout, people)
  expect(printed.rowYears?.map((row) => row.text)).toEqual(['1909', '1882–1886'])
  expect(printed.rowYears).toHaveLength(2)
  const [first, last] = printed.rowYears!
  expect(first.bottom).toBeLessThan(last.top)
  expect(printed.rowYears!.map(row => row.y)).toEqual(['c', 'a'].map(id => layout.cards.get(id)!.y + AVATAR_CY))
  expect(first.top).toBe(layout.cards.get('c')!.y)
  expect(printed.bounds.x).toBeLessThan(layout.bounds.x)
  expect(printed.bounds.x + printed.bounds.w).toBeCloseTo(layout.bounds.x + layout.bounds.w)
})

it('thins uneven rows as the chart shrinks, keeping room on both sides of each visible date', () => {
  const rows = [0, 300, 800, 1200, 1450, 1800, 2200].map((y) => ({ y }))
  const visible = (zoom: number) => rows.filter((_, i) => !i || yearLabelGap(rows, i) * zoom > 26).map(({ y }) => y)
  expect(visible(0.1)).toEqual([0, 300, 800, 1450, 1800, 2200])
  expect(visible(0.03)).toEqual([0, 1450])
  expect(visible(0.005)).toEqual([0])
})

it('keeps a single known date as a point and excludes hidden or undated people from the time scale', () => {
  const [a, b, c, d] = g.persons
  const { rows, ticks, percent } = lifespanRows([
    { ...a, birthYear: 1955, deathYear: 2001 },
    { ...b, birthYear: null, deathYear: 1946 },
    { ...c, hidden: true, birthYear: 1550 },
    { ...d, birthYear: null, deathYear: null },
  ])
  expect(rows.map(row => [row.person.id, row.start, row.end])).toEqual([[b.id, 1946, 1946], [a.id, 1955, 2001]])
  expect(ticks).toEqual([1940, 1960, 1980, 2000, 2020])
  expect(percent(1980)).toBe(50)
})

it('keeps living and private relatives out of both timeline rows and the printed scale', () => {
  const [a, b, c] = g.persons
  const { rows, ticks } = lifespanRows([
    { ...a, birthYear: 1955, deathYear: 2001, living: false },
    { ...b, birthYear: 2025, living: true },
    { ...c, birthYear: 1500, living: false, keepPrivate: true },
  ], true)
  expect(rows.map(row => row.person.id)).toEqual([a.id])
  expect(ticks).toEqual([1940, 1960, 1980, 2000, 2020])
})
