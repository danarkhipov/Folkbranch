import { expect, it } from 'vitest'
import { projectChroniclePolygons } from '../lib/chronicle-world'
import { flatNear, flatOf } from '../components/map/map-chronicle-morph'
import type { Stage } from '../lib/chronicle'

it('keeps a date-line polygon and its hole together instead of spanning the world', () => {
  const [outer, hole] = projectChroniclePolygons({ type: 'Polygon', coordinates: [
    [[179, 0], [-179, 0], [-179, 4], [179, 4], [179, 0]],
    [[-179.5, 1], [-179.2, 1], [-179.2, 2], [-179.5, 1]],
  ] })[0]
  const x = outer.map((p) => p[0])
  expect(Math.max(...x) - Math.min(...x)).toBeLessThan(2)
  expect(hole[0][0]).toBeGreaterThan(255)
})

it('places consecutive stages on the same world copy for morphing', () => {
  const stage = (lon: number): Stage => ({ at: '1900', year: 1900, outline: { type: 'Polygon', coordinates: [[[lon, 0], [lon + 0.2, 0], [lon + 0.2, 1], [lon, 0]]] } })
  const east = stage(179), west = stage(-179)
  expect(Math.abs(flatNear(east, west)[0][0][0] - flatOf(east)[0][0][0])).toBeLessThan(2)
})
