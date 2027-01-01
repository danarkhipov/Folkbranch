// Which family links cannot be right. One judgement for everyone: a program (the assistant, an agent) is refused, a
// person is warned by the screen and may go on, and an import records which links to check. Pure.
import type { ParentKind } from './types'

/** A birth parent is at least this much older than the child. */
export const MIN_PARENT_AGE = 12

export interface Relations {
  persons: { id: string; sex?: string; birthYear?: number | null }[]
  parentChild: { parentId: string; childId: string; kind: string }[]
  unions: { aId: string; bId: string }[]
}

export type NewLink =
  | { type: 'parent'; parentId: string; childId: string; kind?: ParentKind }
  | { type: 'union'; aId: string; bId: string }

export type LinkProblem =
  | { code: 'young-parent'; parentId: string; childId: string; parentBorn: number; childBorn: number }
  | { code: 'parent-is-spouse'; parentId: string; childId: string }
  | { code: 'third-parent'; childId: string }
  | { code: 'second-parent'; childId: string; otherId: string; sex: 'M' | 'F' }
  | { code: 'parent-child-union'; aId: string; bId: string }
  | { code: 'sibling-union'; aId: string; bId: string }

/** What `type` relative to `to` means in links: `other` is the father, mother, son, daughter or spouse of `to`. */
export function linksOf(type: 'father' | 'mother' | 'son' | 'daughter' | 'spouse', to: string, other: string, otherParentId?: string | null, kind: ParentKind = 'birth'): NewLink[] {
  if (type === 'spouse') return [{ type: 'union', aId: to, bId: other }]
  if (type === 'father' || type === 'mother') return [{ type: 'parent', parentId: other, childId: to, kind }]
  return [to, ...(otherParentId ? [otherParentId] : [])].map((parentId) => ({ type: 'parent', parentId, childId: other, kind }))
}

/** Siblings share a parent by birth or adoption; step-siblings are not siblings here. */
const MAKES_SIBLINGS = new Set(['birth', 'adopted'])
const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** The links as they would stand, ready to be asked about any of them, new or already there. */
export function relationIndex(g: Relations) {
  const people = new Map(g.persons.map((p) => [p.id, p]))
  const parents = new Map<string, Relations['parentChild']>()
  for (const l of g.parentChild) parents.set(l.childId, [...(parents.get(l.childId) ?? []), l])
  const married = new Set(g.unions.map((u) => pair(u.aId, u.bId)))
  const parentsOf = (id: string) => parents.get(id) ?? []

  /** What is wrong with this link, the gravest first; nothing when it can be right. */
  return function problems(link: NewLink): LinkProblem[] {
    const out: LinkProblem[] = []
    if (link.type === 'union') {
      const { aId, bId } = link
      const pa = parentsOf(aId), pb = parentsOf(bId)
      if (pa.some((l) => l.parentId === bId) || pb.some((l) => l.parentId === aId)) out.push({ code: 'parent-child-union', aId, bId })
      else if (pa.some((x) => MAKES_SIBLINGS.has(x.kind) && pb.some((y) => y.parentId === x.parentId && MAKES_SIBLINGS.has(y.kind)))) out.push({ code: 'sibling-union', aId, bId })
      return out
    }
    const { parentId, childId, kind = 'birth' } = link
    const parent = people.get(parentId), child = people.get(childId)
    if (kind === 'birth' && parent?.birthYear && child?.birthYear && child.birthYear - parent.birthYear < MIN_PARENT_AGE)
      out.push({ code: 'young-parent', parentId, childId, parentBorn: parent.birthYear, childBorn: child.birthYear })
    if (married.has(pair(parentId, childId))) out.push({ code: 'parent-is-spouse', parentId, childId })
    if (kind !== 'birth') return out
    // Adoptive, foster and step parents do not count: they never stand in the way of the birth parent.
    const birth = parentsOf(childId).filter((l) => l.kind === 'birth' && l.parentId !== parentId)
    if (birth.length >= 2) out.push({ code: 'third-parent', childId })
    else {
      const sex = parent?.sex
      const twin = sex === 'M' || sex === 'F' ? birth.find((l) => people.get(l.parentId)?.sex === sex) : undefined
      if (twin) out.push({ code: 'second-parent', childId, otherId: twin.parentId, sex: sex as 'M' | 'F' })
    }
    return out
  }
}

/** What is wrong with links about to be made, judged with all of them in place. `without` are link ids that leave. */
export function problemsOfNew(g: { persons: Relations['persons']; parentChild: (Relations['parentChild'][number] & { id?: string })[]; unions: (Relations['unions'][number] & { id?: string })[] }, links: NewLink[], without: ReadonlySet<string> = new Set()): LinkProblem[] {
  const problems = relationIndex({
    persons: g.persons,
    parentChild: [...g.parentChild.filter((l) => !without.has(l.id ?? '')), ...links.flatMap((l) => (l.type === 'parent' ? [{ parentId: l.parentId, childId: l.childId, kind: l.kind ?? 'birth' }] : []))],
    unions: [...g.unions.filter((u) => !without.has(u.id ?? '')), ...links.flatMap((l) => (l.type === 'union' ? [l] : []))],
  })
  return links.flatMap(problems)
}

/** A birth year against the birth parents and children already linked. */
export function tooYoung(g: Relations, id: string, born: number) {
  const links = g.parentChild.filter((l) => l.kind === 'birth' && (l.childId === id || l.parentId === id))
  const near = new Set(links.flatMap((l) => [l.parentId, l.childId]))
  const problems = relationIndex({ persons: [...g.persons.filter((p) => near.has(p.id) && p.id !== id), { id, birthYear: born }], parentChild: links, unions: [] })
  return links.flatMap((l) => problems({ type: 'parent', parentId: l.parentId, childId: l.childId })).filter((p) => p.code === 'young-parent')
}

/** Why a program is refused, in words a model can act on. */
export function refusal(p: LinkProblem, name: (id: string) => string): string {
  switch (p.code) {
    case 'young-parent': return `${name(p.parentId)} (${p.parentBorn}) is too young to be the parent of ${name(p.childId)} (${p.childBorn}). Check who is who.`
    case 'parent-is-spouse': return `${name(p.parentId)} and ${name(p.childId)} are spouses: a spouse cannot also be a parent or a child. Remove the marriage first if it was a mistake.`
    case 'third-parent': return `${name(p.childId)} already has two parents. Remove one with remove_relation first, or use kind adopted, foster or step.`
    case 'second-parent': return `${name(p.childId)} already has a ${p.sex === 'M' ? 'father' : 'mother'}: ${name(p.otherId)}. Remove that link first, or use kind adopted, foster or step.`
    case 'parent-child-union': return 'a parent and their child cannot be spouses'
    case 'sibling-union': return 'siblings cannot be spouses'
  }
}
