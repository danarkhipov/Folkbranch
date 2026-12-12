/**
 * What the screen shows while changes are on their way: the server's graph with this device's unsent changes on top, so a
 * value typed offline stays on the card, and a line drawn offline stays on the chart, until the server has it.
 */
import type { Graph, Person, Tie } from '../types'
import type { Mutation } from './engine'

export function applyPending(graph: Graph, changes: readonly Mutation[]): Graph {
  if (!changes.length) return graph
  let persons = graph.persons
  let ties = graph.ties
  for (const m of changes) {
    const p = m.payload as Record<string, unknown>
    switch (`${m.entity}.${m.op}`) {
      case 'person.update': {
        const patch = p.patch as Partial<Person>
        persons = persons.map((x) => (x.id === p.id ? { ...x, ...patch } : x))
        break
      }
      case 'tie.add':
        if (!ties?.some((t) => t.id === m.tempId)) ties = [...(ties ?? []), { direction: 'mutual', ...(p as Partial<Tie>), id: m.tempId ?? m.id } as Tie]
        break
      case 'tie.update': {
        const { id, ...rest } = p
        ties = ties?.map((t) => (t.id === id ? { ...t, ...(rest as Partial<Tie>) } : t))
        break
      }
      case 'tie.remove':
        ties = ties?.filter((t) => t.id !== p.id)
        break
      case 'person.delete': {
        // Gone with the links that hang on it, as the server will do.
        persons = persons.filter((x) => x.id !== p.id)
        ties = ties?.filter((t) => t.aId !== p.id && t.bId !== p.id)
        break
      }
    }
  }
  if (persons === graph.persons && ties === graph.ties) return graph
  const ids = new Set(persons.map((x) => x.id))
  // Links to a card deleted here go with it.
  const parentChild = persons.length === graph.persons.length ? graph.parentChild : graph.parentChild.filter((l) => ids.has(l.parentId) && ids.has(l.childId))
  const unions = persons.length === graph.persons.length ? graph.unions : graph.unions.filter((u) => ids.has(u.aId) && ids.has(u.bId))
  return { ...graph, persons, parentChild, unions, ...(ties ? { ties } : {}) }
}
