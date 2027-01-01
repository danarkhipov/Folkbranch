// Partners into blocks, the order along a chain of marriages, and blocks kept in order and apart.
import type { Graph } from '../../types'
import type { Block } from './spacing'

/** Groups spouses into blocks, refusing a merge that would put a parent and child side by side. */
export function buildBlocks(g: Graph) {
  const parentsOf = new Map<string, string[]>()
  for (const l of g.parentChild) parentsOf.set(l.childId, [...(parentsOf.get(l.childId) ?? []), l.parentId])
  const members = new Map<string, Set<string>>(g.persons.map((p) => [p.id, new Set([p.id])]))
  const blockOf = new Map<string, string>(g.persons.map((p) => [p.id, p.id]))
  const adjacency = new Map<string, string[]>()
  for (const u of g.unions) {
    const a = blockOf.get(u.aId), b = blockOf.get(u.bId)
    if (a === undefined || b === undefined) continue
    if (a !== b) {
      const merged = new Set([...members.get(a)!, ...members.get(b)!])
      const related = [...merged].some((m) => (parentsOf.get(m) ?? []).some((p) => merged.has(p)))
      if (related) continue // e.g. marriage across generations: stays a long line
      for (const m of members.get(b)!) blockOf.set(m, a)
      members.set(a, merged)
      members.delete(b)
    }
    adjacency.set(u.aId, [...(adjacency.get(u.aId) ?? []), u.bId])
    adjacency.set(u.bId, [...(adjacency.get(u.bId) ?? []), u.aId])
  }
  return { members, blockOf, adjacency, parentsOf }
}

/** Walks the spouse chain from an end, so partners end up next to each other. */
export function chainOrder(ids: string[], adjacency: Map<string, string[]>) {
  const ends = ids.filter((i) => (adjacency.get(i)?.length ?? 0) === 1)
  const out: string[] = []
  const seen = new Set<string>()
  const walk = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    out.push(id)
    ;(adjacency.get(id) ?? []).forEach(walk)
  }
  walk(ends[0] ?? ids[0])
  ids.forEach(walk)
  // A hub with several spouses sits between them: s1, hub, s2.
  const hub = ids.find((i) => (adjacency.get(i)?.length ?? 0) > 1)
  if (hub && ids.length === 3 && out[1] !== hub) {
    const others = out.filter((x) => x !== hub)
    return [others[0], hub, others[1]]
  }
  return out
}

/**
 * The closest positions to `want` that keep the blocks in order and apart: pool adjacent
 * violators. It treats everyone fairly, unlike pushing blocks along in one direction.
 */
export function placeInOrder(blocks: Block[], want: number[], gap: number, weight: (b: Block) => number = () => 1) {
  const pools: { sum: number; n: number; offset: number[] }[] = []
  let shift = 0
  blocks.forEach((b, i) => {
    shift += i ? blocks[i - 1].width / 2 + gap + b.width / 2 : 0
    pools.push({ sum: (want[i] - shift) * weight(b), n: weight(b), offset: [shift] })
    while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.n > pools.at(-1)!.sum / pools.at(-1)!.n) {
      const top = pools.pop()!
      const under = pools.at(-1)!
      under.sum += top.sum
      under.n += top.n
      under.offset.push(...top.offset)
    }
  })
  let i = 0
  for (const pool of pools) {
    const base = pool.sum / pool.n
    for (const off of pool.offset) blocks[i++].x = base + off
  }
}

/** A line passing through a row on its way to children further down holds a place in that row. */
export function passKey(f: string, childRank: number, rank: number) {
  return `pass:${f}@${childRank}:${rank}`
}
