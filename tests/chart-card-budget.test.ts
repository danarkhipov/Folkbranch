import { expect, it } from 'vitest'
import { hitScale } from '../components/chart-view-movement'
import { closestBatch, lookAt, redrawLook } from '../components/chart-cards'

it('settles fully drawn cards and faces to the same dots as new arrivals, only after motion', () => {
  const dot = lookAt(0.03)
  for (const old of [lookAt(1), lookAt(0.06)]) {
    expect(redrawLook(old, dot, true)).toBeNull()
    expect(redrawLook(old, dot, false)).toEqual(dot)
  }
  expect(redrawLook(dot, dot, false)).toBeNull()
})

it('selects a bounded frame in stable distance order without changing keyboard order', () => {
  const ids = Array.from({ length: 5000 }, (_, i) => String(i))
  const distance = (id: string) => Math.abs(Number(id) - 2713)
  const order = [...ids].sort((a, b) => distance(a) - distance(b))
  for (const limit of [2, 24, 64]) expect(closestBatch(ids, limit, distance)).toEqual(order.slice(0, limit))
  expect(ids[0]).toBe('0')
})

it('keeps one overview hit scale without narrowing fine or coarse line and tie targets', () => {
  for (const k of [0.01, 0.05, 0.24, 0.3]) {
    expect(hitScale(k)).toBe(0.3)
    for (const [width, max] of [[12, 40], [24, 56], [16, 40], [26, 60]]) {
      expect(Math.min(max, width / hitScale(k))).toBe(max)
    }
  }
  expect(hitScale(0.65)).toBe(0.65)
})
