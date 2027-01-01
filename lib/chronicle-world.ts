import { mercator, type World } from './map/map-motion'
import type { Polygon, MultiPolygon, Ring } from './chronicle'

/** Project rings continuously over the date line, and keep holes on their outer ring's world. */
export function projectChroniclePolygons(outline: Polygon | MultiPolygon): World[][][] {
  const polygons = outline.type === 'Polygon' ? [outline.coordinates] : outline.coordinates
  return polygons.map((rings) => {
    let anchor: number | undefined
    return rings.map((ring: Ring) => {
      let crossed = false
      const points: World[] = []
      for (const [lon, lat] of ring) {
        const p = mercator([lat, lon])
        if (points.length) {
          const shift = Math.round((points[points.length - 1][0] - p[0]) / 256)
          if (shift) crossed = true
          p[0] += shift * 256
        }
        points.push(p)
      }
      const center = points.reduce((sum, p) => sum + p[0], 0) / (points.length || 1)
      const shift = anchor === undefined ? (crossed && center < 128 ? 256 : 0) : Math.round((anchor - center) / 256) * 256
      if (shift) for (const p of points) p[0] += shift
      if (anchor === undefined) anchor = center + shift
      return points
    })
  })
}
