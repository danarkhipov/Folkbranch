import type { Graph, ParentLink, Person } from '../types'

/**
 * The most rings fanSlots lays out. Each ring doubles the width (2**rings slots at the last ring), so an unchecked
 * rings value from a bad input would ask for an array too big to build. 12 rings is 8191 slots, far beyond the 5 the
 * window shows.
 */
export const FAN_MAX_RINGS = 12
/** The default depth for fanGenerations: the generations counted above the root. */
export const FAN_MAX_GENERATIONS = 1000

type Lineage = {
  byId: Map<string, Person>
  /** Father and mother of a person, chosen the same way for every caller. A slot with nobody known stays null. */
  parentsOf: (id: string) => [Person | null, Person | null]
}

/** One pass over the graph: a lookup of people by id and of parent links by child, so no caller scans every link. */
function lineage(graph: Graph): Lineage {
  const byId = new Map(graph.persons.map((p) => [p.id, p]))
  const linksByChild = new Map<string, ParentLink[]>()
  for (const link of graph.parentChild) {
    const list = linksByChild.get(link.childId)
    if (list) list.push(link)
    else linksByChild.set(link.childId, [link])
  }
  const parentsOf = (id: string): [Person | null, Person | null] => {
    const list = linksByChild.get(id) ?? []
    const people = [...list.filter((l) => l.kind === 'birth'), ...list.filter((l) => l.kind !== 'birth')].flatMap((l) => byId.get(l.parentId) ?? [])
    const father = people.find((p) => p.sex === 'M') ?? null
    const mother = people.find((p) => p.sex === 'F') ?? null
    const rest = people.filter((p) => p !== father && p !== mother)
    return [father ?? rest.shift() ?? null, mother ?? rest.shift() ?? null]
  }
  return { byId, parentsOf }
}

/** A ring count as a whole number from 0 to FAN_MAX_RINGS. NaN means the default of 5. */
function clampRings(rings: number): number {
  const whole = Number.isNaN(rings) ? 5 : Math.floor(rings)
  return Math.min(Math.max(whole, 0), FAN_MAX_RINGS)
}

/** Ancestors by place in the fan: the father's side first, then the mother's. A slot with nobody known stays empty. */
export function fanSlots(rootId: string, graph: Graph, rings = 5): (Person | null)[][] {
  const { byId, parentsOf } = lineage(graph)
  const depth = clampRings(rings)
  const levels: (Person | null)[][] = [[byId.get(rootId) ?? null]]
  for (let g = 1; g <= depth; g++) levels.push(levels[g - 1].flatMap((p) => (p ? parentsOf(p.id) : [null, null])))
  return levels
}

/**
 * The known ancestors of a person, one list per generation: [0] is the root, [1] the parents, and so on up to `limit`
 * generations above the root. A person appears once, in the first generation where they are reached (their shortest
 * distance from the root), so a cycle or a shared ancestor cannot repeat or loop. Empty places are skipped, not kept.
 * The list stops at the first generation with nobody new, so a chain of 1000 people gives 1001 lists, not 2**1000 slots.
 * Within a generation the order follows fanSlots (father's side first). Walks each person once: time and memory grow
 * with the number of people, not with the number of generations.
 * An unknown root gives an empty list. Pass a graph already limited to what the reader may see.
 */
export function fanGenerations(rootId: string, graph: Graph, limit = FAN_MAX_GENERATIONS): string[][] {
  const { byId, parentsOf } = lineage(graph)
  const root = byId.get(rootId)
  if (!root) return []
  const deepest = Number.isNaN(limit) ? FAN_MAX_GENERATIONS : Math.max(Math.floor(limit), 0)
  const seen = new Set<string>([root.id])
  const generations: string[][] = [[root.id]]
  let frontier: Person[] = [root]
  for (let g = 1; g <= deepest && frontier.length > 0; g++) {
    const next: Person[] = []
    for (const person of frontier) {
      for (const parent of parentsOf(person.id)) {
        if (parent && !seen.has(parent.id)) {
          seen.add(parent.id)
          next.push(parent)
        }
      }
    }
    if (next.length === 0) break
    generations.push(next.map((p) => p.id))
    frontier = next
  }
  return generations
}

/** Keep only branches that reach the requested outer ring, including when the first parent line ends early. */
export function fanBranches(generations: string[][], graph: Graph, offset: number, end: number) {
  const { parentsOf } = lineage(graph)
  let found = new Set(generations[end])
  for (let i = end - 1; i >= offset; i--) {
    found = new Set(generations[i].filter(id => parentsOf(id).some(p => p && found.has(p.id))))
  }
  return [...found]
}
