import type { Graph } from '../types'
import type { Layout, Order } from './layout-types'
import { PITCH } from './metrics'

// A live edit can reuse the exact positions, including lanes reserved for
// lines passing through a row. Export and initial open remain stateless.
export const displayed = new WeakMap<Layout, Pick<Order, 'rows' | 'compact'>>()

export function insertChild(previous: Layout, g: Graph, gap: number): Order | undefined {
  const saved = displayed.get(previous)
  if (!saved || previous.cards.size + 1 !== g.persons.length || previous.unions.length !== g.unions.length) return
  const added = g.persons.filter(p => !previous.cards.has(p.id))
  if (added.length !== 1) return
  const id = added[0].id
  const parents = g.parentChild.filter(l => l.childId === id).map(l => l.parentId)
  if (!parents.length || parents.some(p => !previous.cards.has(p))) return
  const prior = new Set(previous.edges.flatMap(e => e.parentIds.map(p => JSON.stringify([p,e.childId]))))
  const unions = new Map(previous.unions.map(u => [u.id,u.union]))
  if (g.unions.some(u => unions.get(u.id)?.aId !== u.aId || unions.get(u.id)?.bId !== u.bId)) return
  for (const link of g.parentChild) if (link.childId !== id && !prior.delete(JSON.stringify([link.parentId,link.childId]))) return
  if (prior.size) return
  const rows = saved.rows.map(row => row.map(b => ({...b})))
  const rank = rows.findIndex(row => row.some(b => parents.every(p => b.slots.includes(p)))) + 1
  if (!rank) return
  const row = rows[rank] ?? (rows[rank] = [])
  const target = parents.reduce((sum,p) => sum + previous.cards.get(p)!.x,0) / parents.length
  let at = 0, x = Infinity
  for (let i = 0; i <= row.length; i++) {
    const left = i > 0 ? row[i-1] : undefined, right = i < row.length ? row[i] : undefined
    const lo = left ? left.x + (left.width+PITCH)/2 + gap : -Infinity
    const hi = right ? right.x - (right.width+PITCH)/2 - gap : Infinity
    const option = Math.max(lo,Math.min(hi,target))
    if (lo <= hi && Math.abs(option-target) < Math.abs(x-target)) { at = i; x = option }
  }
  // Avoid a line to the far edge. Open a local space by pushing neighbours.
  if (Math.abs(x-target) > 3*PITCH) {
    const fallback = { at, x }
    const shifts = new Map<typeof row[number], number>()
    at = row.findIndex(b => b.x >= target)
    if (at < 0) at = row.length
    x = target
    for (const dir of [-1,1]) {
      let edge = x + dir*PITCH/2
      for (let i = dir < 0 ? at-1 : at; row[i]; i+=dir) {
        const b = row[i], limit = edge + dir*(gap+b.width/2)
        if (dir*(b.x-limit) >= 0) break
        shifts.set(b,b.x)
        b.x = limit
        edge = limit + dir*b.width/2
      }
    }
    if (shifts.size > 12 && Math.abs(fallback.x-target) < 10*PITCH) {
      for (const [b,old] of shifts) b.x = old
      at = fallback.at; x = fallback.x
    }
  }
  row.splice(at,0,{ key:id, rank, x, width:PITCH, slots:[id], birth:added[0].birthYear ?? 9999 })
  return { key:'', rows, edges:[], compact:saved.compact, settled:{screen:rows.map(row => row.map(b => b.x))} }
}
