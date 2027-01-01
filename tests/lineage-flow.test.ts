import { expect, it } from 'vitest'
import { Family } from '../lib/kinship'
import { layoutFamily } from '../lib/graph/layout'
import { junction, lineageFlow } from '../lib/graph/lineage-flow'
import { lineageOf } from '../lib/graph/select'
import type { Graph } from '../lib/types'

const graph = {
  persons: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => ({ id, sex: 'U' })),
  unions: [['a', 'b'], ['c', 'd'], ['a', 'f']].map(([aId, bId], i) => ({ id: 'u' + i, aId, bId, kind: 'marriage' })),
  parentChild: [['a', 'c'], ['b', 'c'], ['c', 'e'], ['d', 'e'], ['a', 'g'], ['f', 'g']]
    .map(([parentId, childId], i) => ({ id: String(i), parentId, childId, kind: 'birth', certainty: 'family' })),
} as unknown as Graph
const layout = layoutFamily(graph)
const run = (source: string, hover = false) => lineageFlow(layout, source, new Set(lineageOf(new Family(graph), source).pairs.keys()), hover)

it('starts from either physical end of a union and waits for the child before its own marriage', () => {
  const u = layout.unions.find(u => u.id === 'u0')!
  for (const [i, end] of u.ends.entries()) {
    const { arrival, strokes } = run(end.id)
    expect(strokes.get(u.id)!.filter(s => s.delay === 0).map(s => s.reverse)).toEqual([i === 1])
    expect(arrival.get(junction(u.id))).toBeGreaterThan(0)
    expect(arrival.get('c')).toBeGreaterThan(arrival.get(junction(u.id))!)
    expect(Math.min(...strokes.get('u1')!.map(s => s.delay))).toBe(arrival.get('c'))
    expect(arrival.get('e')).toBeGreaterThan(arrival.get(junction('u1'))!)
    const hover = run(end.id, true)
    expect(Math.max(...hover.arrival.values())).toBeLessThanOrEqual(500)
    expect(hover.arrival.get('e')).toBeCloseTo(arrival.get('e')! / 3)
    expect(Math.max(...arrival.values())).toBeLessThanOrEqual(1500)
  }
})

it('runs up from a child and splits at the parents’ junction', () => {
  const { arrival, strokes } = run('e')
  expect(strokes.get(layout.edges.find(e => e.childId === 'e')!.id)!.find(s => !s.delay)?.reverse).toBe(true)
  for (const id of ['c', 'd']) expect(arrival.get(id)).toBeGreaterThan(arrival.get(junction('u1'))!)
  expect(arrival.get('a')).toBeGreaterThan(arrival.get('c')!)
})

it('starts both marriages together and follows each branch from its own junction', () => {
  const { arrival, strokes } = run('a')
  for (const [union, child] of [['u0', 'c'], ['u2', 'g']]) {
    expect(Math.min(...strokes.get(union)!.map(s => s.delay))).toBe(0)
    expect(arrival.get(child)).toBeGreaterThan(arrival.get(junction(union))!)
  }
})

it('paints a shared stem and overlapping bars once, including on the way back from a child', () => {
  const edges = ['c', 'd'].map((childId, i) => ({
    ...layout.edges[0], id: childId, parentIds: ['a'], childId, familyKey: 'a',
    path: 'M0 0L0 50L' + (i + 1) * 100 + ' 50L' + (i + 1) * 100 + ' 100',
  }))
  const { strokes, arrival } = lineageFlow({ ...layout, edges, unions: [] }, 'c', new Set(['a|c', 'a|d']))
  const parts = [...strokes.values()].flat()
  expect(parts.map(s => s.path).sort()).toEqual(['M0,0L0,50', 'M0,50L100,50', 'M100,50L100,100', 'M100,50L200,50', 'M200,50L200,100'])
  expect(arrival.get('d')).toBe(arrival.get('a'))
  expect(parts.find(s => s.path === 'M100,50L200,50')?.delay).toBe(parts.find(s => s.path === 'M100,50L100,100')!.duration)
})
