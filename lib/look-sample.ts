// Whom the preview of a chart's look shows: a few people close by (a couple, their child and, when there is one, a second child, as one line straight down shows no corners) and a part of the family around them,
// taken from the family itself, so the choice is made on one's own relatives and a family of thousands costs no more than
// a small one. A family too small for that is replaced by an invented one, with words for names. Pure.
import { subgraph } from './graph/select'
import type { Graph, Person, Sex } from './types'

export const FAR_PEOPLE = 20
/** Fewer than this says nothing about how a family looks from afar. */
const FEW = 8

/** The couple and one or two of their children to look at closely: around `rootId` when possible, with as many photos as there are. */
function closeUp(g: Graph, rootId: string | null): string[] | null {
  const shown = new Map(g.persons.filter((p) => !p.hidden).map((p) => [p.id, p]))
  const parents = new Map<string, string[]>()
  for (const l of g.parentChild) if (shown.has(l.childId) && shown.has(l.parentId)) parents.set(l.childId, [...(parents.get(l.childId) ?? []), l.parentId])
  const couples = new Set(g.unions.flatMap((u) => [`${u.aId} ${u.bId}`, `${u.bId} ${u.aId}`]))
  const familyOf = (up: string[]) => up.toSorted().join(' ')
  const siblings = Map.groupBy([...parents].filter(([, up]) => up.length === 2), ([, up]) => familyOf(up))
  let best: string[] | null = null, most = -1
  for (const [child, up] of parents) {
    if (up.length < 2 || !couples.has(`${up[0]} ${up[1]}`)) continue
    const other = siblings.get(familyOf(up))?.find(([id]) => id !== child)?.[0]
    const few = [...up.slice(0, 2), child, ...(other ? [other] : [])]
    const score = few.filter((id) => shown.get(id)!.avatarMediaId).length + (few.length > 3 ? 6 : 0) + (child === rootId ? 10 : few.includes(rootId ?? '') ? 5 : 0)
    if (score > most) { best = few; most = score }
  }
  return best
}

/** The nearest relatives of these people, up to `limit`, going out in circles. */
function around(g: Graph, from: string[], limit: number): Set<string> {
  const next = new Map<string, string[]>()
  const link = (a: string, b: string) => { next.set(a, [...(next.get(a) ?? []), b]); next.set(b, [...(next.get(b) ?? []), a]) }
  for (const u of g.unions) link(u.aId, u.bId)
  for (const l of g.parentChild) link(l.parentId, l.childId)
  const seen = new Set(from)
  for (const id of seen) for (const other of next.get(id) ?? []) { if (seen.size >= limit) return seen; seen.add(other) }
  return seen
}

const person = (id: string, givenName: string, sex: Sex, birthYear: number, deathYear: number | null): Person => ({
  id, givenName, surname: '', maidenName: '', patronymic: '', otherNames: '', sex, birthDate: String(birthYear), birthYear, birthPlace: '',
  deathDate: deathYear ? String(deathYear) : '', deathYear, deathPlace: '', living: !deathYear, certainty: 'family', avatarMediaId: null, avatarCrop: null,
  updatedAt: 0, tags: [], facts: [], sources: [], claims: [],
})

/** Four generations of nobody in particular. `words`: what a man and a woman of each generation is called, the eldest first. */
export function inventedFamily(words: readonly (readonly [string, string])[]): Graph {
  const g: Graph = { persons: [], parentChild: [], unions: [] }
  // Each couple: its generation, and the number of children; the first child of a couple heads one of the next.
  const couple = (gen: number, child: string | null, kids: number): void => {
    const id = `look-${g.persons.length}`, mate = `look-${g.persons.length + 1}`
    const year = 1905 + gen * 27 + (g.persons.length % 5), gone = gen < 2 ? year + 74 : null
    const sex: Sex = g.persons.length % 4 < 2 ? 'M' : 'F'
    const word = (s: Sex) => words[gen][s === 'M' ? 0 : 1], other: Sex = sex === 'M' ? 'F' : 'M'
    g.persons.push(person(id, word(sex), sex, year, gone), person(mate, word(other), other, year + 2, gone && gone + 6))
    if (child) for (const parentId of child.split(' ')) g.parentChild.push({ id: `${parentId}-${id}`, parentId, childId: id, kind: 'birth', certainty: 'family' })
    g.unions.push({ id: `${id}-${mate}`, aId: id, bId: mate, kind: 'marriage', startDate: '', endDate: '', place: '', certainty: 'family' })
    for (let i = 0; i < kids; i++) {
      if (gen < 2) couple(gen + 1, `${id} ${mate}`, gen === 0 ? 2 : 1 + (i % 2))
      else {
        const kid = `look-${g.persons.length}`, s: Sex = g.persons.length % 2 ? 'F' : 'M'
        g.persons.push(person(kid, words[3][s === 'M' ? 0 : 1], s, 1988 + i * 3, null))
        for (const parentId of [id, mate]) g.parentChild.push({ id: `${parentId}-${kid}`, parentId, childId: kid, kind: 'birth', certainty: 'family' })
      }
    }
  }
  couple(0, null, 2)
  return g
}

export interface LookSample { near: Graph; far: Graph; /** The people are invented: the family is too small to show. */ invented: boolean }

export function lookSample(g: Graph, rootId: string | null, words: readonly (readonly [string, string])[]): LookSample {
  // Relationship lines have a look of their own, which is not chosen here.
  const own = { ...g, ties: [] }
  const few = closeUp(own, rootId)
  if (few) {
    const many = around(own, few, FAR_PEOPLE)
    if (many.size >= FEW) return { near: subgraph(own, (id) => few.includes(id)), far: subgraph(own, (id) => many.has(id)), invented: false }
  }
  const all = inventedFamily(words)
  const nearest = closeUp(all, null)!
  return { near: subgraph(all, (id) => nearest.includes(id)), far: all, invented: true }
}

/** Three generations, two sets of grandparents and a remarriage with no children.
 * Both partners in the middle have parents, so packing the rows makes visible steps. */
export function styleFamily(words: readonly (readonly [string, string])[], [formerWife, wife]: readonly [string, string]): Graph {
  const g: Graph = { persons: [], parentChild: [], unions: [] }
  const add = (generation: number, sex: 'M' | 'F', year: number, name = words[generation][sex === 'M' ? 0 : 1]) => {
    const id = `sample-${g.persons.length}`
    g.persons.push(person(id, name, sex, year, generation ? null : year + 74))
    return id
  }
  const couple = (aId: string, bId: string, children: string[], endDate = '') => {
    g.unions.push({ id: `${aId}-${bId}`, aId, bId, kind: 'marriage', startDate: '', endDate, place: '', certainty: 'family' })
    for (const childId of children) for (const parentId of [aId, bId]) {
      g.parentChild.push({ id: `${parentId}-${childId}`, parentId, childId, kind: 'birth', certainty: 'family' })
    }
  }
  const mother = add(1, 'F', 1961), father = add(1, 'M', 1959)
  const son = add(2, 'M', 1985), daughter = add(2, 'F', 1988)
  couple(add(0, 'M', 1930), add(0, 'F', 1933), [mother])
  couple(add(0, 'M', 1932), add(0, 'F', 1935), [father])
  couple(mother, father, [son, daughter])
  couple(son, add(2, 'F', 1986, formerWife), [], '2013')
  couple(son, add(2, 'F', 1989, wife), [])
  return g
}
