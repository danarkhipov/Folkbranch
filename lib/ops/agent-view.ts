// What a model is given of the archive. The assistant and every token get their answers through here, on every way out (the
// tools, REST, a GEDCOM file, the history), so a rule about what stays with people is written once.
import type { Graph } from '../types'
import { agentMarkerFilter } from './marker-check'
import { agentTieFilter, tieChangeShown } from './ties'

/** Which relationship lines of this graph a model may be given. */
export function tiesForModel(g: Graph) {
  let living: Map<string, boolean> | undefined
  return agentTieFilter((id) => (living ??= new Map(g.persons.map((p) => [p.id, p.living]))).get(id))
}

/** The same graph without the markers and the relationship lines that are not sent to a model. The graph itself is shared and stays as it is. */
export function graphForModel(g: Graph): Graph {
  const marker = agentMarkerFilter()
  return {
    ...g,
    persons: g.persons.map((p) => (p.markers?.length ? { ...p, markers: p.markers.filter((m) => marker(m, p.living)) } : p)),
    ties: (g.ties ?? []).filter(tiesForModel(g)),
  }
}

/** Whether a change to a relationship line may be told to a model. */
export const tieChangeForModel = (g: Graph) => tieChangeShown(g, tiesForModel(g))
