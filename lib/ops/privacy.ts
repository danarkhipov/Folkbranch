// What a reader may not see. Every way out of the archive goes through these: the graph, pages, photos, history,
// exports. A reader sees the dead, and themself; the living, and anyone the family keeps private, stay on the chart as
// unnamed cards.
import type { Graph, Person, Sex } from '../types'
import { type Actor, OpError, seesOnlyPublic } from './core'

/** Whom a reader may not see: the living, and anyone marked private. */
export const isPrivate = (p: { living: boolean; keepPrivate?: boolean }) => p.living || !!p.keepPrivate

export function hiddenFor(actor: Actor, p: { id: string; living: boolean; keepPrivate?: boolean }) {
  if (actor.guest?.only && !actor.guest.only.has(p.id)) return true
  return seesOnlyPublic(actor) && isPrivate(p) && p.id !== actor.personId
}

/** The same card with nothing in it that could say who this is. */
export const maskPerson = (p: Person): Person => ({ ...p, givenName: '', surname: '', maidenName: '', patronymic: '', otherNames: '', birthDate: '', birthYear: null, birthPlace: '', birthPlaceId: null, deathDate: '', deathYear: null, deathPlace: '', deathPlaceId: null, sex: 'U' as Sex, avatarMediaId: null, avatarCrop: null, tags: [], facts: [], sources: [], claims: [], markers: [], hidden: true })

/** Who is masked for this person, given the graph they were sent. Empty for anyone who sees everyone. */
export const hiddenIn = (actor: Actor, graph: Graph) => (seesOnlyPublic(actor) ? new Set(graph.persons.filter((p) => p.hidden).map((p) => p.id)) : new Set<string>())

/**
 * Who is shown as living or private is a person's call, not an agent's (docs/FOR_AGENTS.md): an agent can neither
 * flip `living` or `keepPrivate`, nor record a death (date, year or place) for someone living, which would show their
 * card to readers. `change` is what would be written; `current` the card as it stands.
 */
export function assertAgentKeepsVisibility(actor: Actor, current: { living: boolean; keepPrivate?: boolean }, change: Record<string, unknown>) {
  if (!actor.assistant && !actor.tokenId) return
  const livingAfter = change.living !== undefined ? change.living : change.deathDate ? false : current.living
  const deathData = ['deathDate', 'deathYear', 'deathPlace', 'deathPlaceId'].some((k) => !!change[k])
  if (livingAfter !== current.living || (current.living && deathData))
    throw new OpError(403, 'an agent cannot change who is shown as living, or record a death for a living person; a person sets it on the card')
  if (change.keepPrivate !== undefined && !!change.keepPrivate !== !!current.keepPrivate) throw new OpError(403, 'an agent cannot choose who sees a card; an editor sets it on the card')
}
