import type { Layout } from './layout-types'

/** Measure the orthogonal skeleton. A rounded corner's control point is its old vertex. */
export function routeScore(layout: Layout) {
  type Run = { a: number; b: number; z: number; family: string }
  const horizontal: Run[] = [], vertical: Run[] = []
  let longest = 0, length = 0, bends = 0
  for (const [family, edges] of Map.groupBy(layout.edges, e => e.familyKey)) {
    const runs = new Map<string, Run[]>()
    for (const edge of edges) {
      let x = 0, y = 0, distance = 0
      for (const m of edge.path.matchAll(/([MLQ])([-\d.]+) ([-\d.]+)/g)) {
        const u = +m[2], v = +m[3]
        if (m[1] !== 'M' && (x !== u || y !== v)) {
          const h = y === v, z = h ? y : x, key = (h ? 'h' : 'v') + z
          const a = h ? x : y, b = h ? u : v
          if (!runs.has(key)) runs.set(key, [])
          runs.get(key)!.push({ family, z, a: Math.min(a,b), b: Math.max(a,b) })
          distance += Math.abs(a-b)
        }
        x = u; y = v
      }
      longest = Math.max(longest, distance)
    }
    for (const [key,list] of runs) {
      const out = key.startsWith('h') ? horizontal : vertical
      let last: Run | undefined
      for (const s of list.sort((a,b) => a.a-b.a)) {
        if (last && s.a <= last.b) last.b = Math.max(last.b,s.b)
        else { last = s; out.push(s) }
      }
    }
  }
  let crossings = 0, tight = 0
  for (const h of horizontal) for (const v of vertical) {
    if (h.family !== v.family && h.a < v.z && v.z < h.b && v.a < h.z && h.z < v.b) crossings++
  }
  for (const list of [horizontal,vertical]) {
    list.sort((a,b) => a.z-b.z)
    for (const [i,a] of list.entries()) {
      length += a.b-a.a
      for (let j=i+1; j<list.length && list[j].z-a.z<20; j++) {
        const b=list[j]
        if (a.family !== b.family && Math.min(a.b,b.b)-Math.max(a.a,b.a)>=40) tight++
      }
    }
  }
  bends = horizontal.length
  return { crossings, cost: length + 2 * longest + 140 * bends + 80 * tight }
}
