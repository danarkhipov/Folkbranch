// How the tools name people, and the one refusal for someone the caller may not see.
import { lifeYearsData, type Lang, type Person } from '../../types'
import { type Actor, OpError } from '../core'
import { getGraph } from '../people'
import { archiveLang } from '../settings'

export const lang = (): Lang => archiveLang()
export const brief = (p: Person) => (p.hidden ? { id: p.id, hidden: true } : { id: p.id, name: fullName(p), years: lifeYearsData(p), sex: p.sex, living: p.living, place: p.birthPlace })
export const fullName = (p: Person) => [p.givenName, p.patronymic, p.surname].filter(Boolean).join(' ')

export function visiblePerson(actor: Actor, id: string) {
  const g = getGraph(actor)
  const p = g.persons.find((x) => x.id === id)
  if (!p || p.hidden) throw new OpError(404, `person ${id} not found`)
  return { g, p }
}

export const personNameOf = (a: Actor, id: string) => { const p = getGraph(a).persons.find((x) => x.id === id); return p && !p.hidden ? fullName(p) : '' }
