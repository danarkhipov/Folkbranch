// The order of the chart's rows found ahead, in a worker (lib/graph/order-ahead.ts), is the very one the page would find for itself.
import { afterEach, expect, it, vi } from 'vitest'
import { adoptOrder, findOrder, layoutFamily, type OrderInput } from '../lib/graph/layout'
import { orderAhead } from '../lib/graph/order-ahead'
import type { Graph } from '../lib/types'

/** Four generations, with second marriages and a cousin in between, and names of every length. */
const family = (tag: string): Graph => {
  const persons = Array.from({ length: 40 }, (_, i) => ({ id: `${tag}${i}`, sex: i % 2 ? 'F' : 'M', givenName: 'И'.repeat(1 + (i % 17)), surname: 'Длинная-Фамилия'.slice(0, i % 15), birthYear: 1850 + Math.floor(i / 10) * 28, birthDate: '', deathDate: '', living: i > 30 }))
  const unions = Array.from({ length: 18 }, (_, i) => ({ id: `${tag}u${i}`, aId: `${tag}${2 * i}`, bId: `${tag}${2 * i + 1}`, kind: 'marriage' }))
  const parentChild = Array.from({ length: 30 }, (_, i) => i + 10).flatMap((c) => { const f = 2 * (((c * 7) % 10) >> 1) + 10 * (Math.floor(c / 10) - 1); return [f, f + 1].map((p) => ({ id: `${tag}l${c}-${p}`, parentId: `${tag}${p}`, childId: `${tag}${c}`, kind: 'birth' })) })
  return { persons, unions, parentChild } as never
}
const shape = (g: Graph, pins: Record<string, number> = {}): OrderInput => structuredClone({ pins, persons: g.persons.map(({ id, sex, birthYear }) => ({ id, sex, birthYear })), parentChild: g.parentChild.map(({ parentId, childId }) => ({ parentId, childId })), unions: g.unions.map(({ aId, bId }) => ({ aId, bId })) })
/** The last order is kept between calls: another family makes the next search start from nothing. */
const forget = () => layoutFamily(family('other'))

afterEach(() => vi.unstubAllGlobals())

it.each([['nobody placed', {}], ['cards placed by hand', { p12: 900, 'row:p12': 2 }]] as const)('gives the same chart, %s', (_, pins) => {
  const g = family('p')
  forget()
  const own = layoutFamily(g, { pins, rootsBelow: true })
  forget()
  const order = structuredClone(findOrder(shape(g, pins)))
  forget()
  adoptOrder(order)
  expect(layoutFamily(g, { pins, rootsBelow: true })).toEqual(own)
})

it('is not used for another family', () => {
  const g = family('p'), other = family('q')
  forget()
  const own = layoutFamily(other)
  adoptOrder(findOrder(shape(g)))
  expect(layoutFamily(other)).toEqual(own)
})

it('lets the opening go on when the worker does not come, and when it never answers', async () => {
  vi.useFakeTimers()
  const made: { onerror?: (e: unknown) => void; terminate: () => void }[] = []
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('Worker', class { onerror?: (e: unknown) => void; terminate = vi.fn(); postMessage() {} constructor() { made.push(this) } })
  const lost = orderAhead(family('p'), {}, new AbortController().signal)
  made[0].onerror!({ preventDefault() {} })
  await lost
  let done = false
  void orderAhead(family('p'), {}, new AbortController().signal).then(() => { done = true })
  await vi.advanceTimersByTimeAsync(5000)
  expect(done).toBe(false)
  await vi.advanceTimersByTimeAsync(1500)
  expect(done).toBe(true)
  expect(made[1].terminate).toHaveBeenCalled()
  vi.useRealTimers()
})
