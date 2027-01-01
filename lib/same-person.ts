// Whether two cards are one person. One answer for the agent about to add someone, a file being merged, the text import
// and the list of possible duplicates; each asks for as much certainty as what it will do needs. Pure.
import { foldText } from './util/fold'

export interface Who { givenName: string; patronymic?: string | null; surname?: string | null; maidenName?: string | null; sex?: string | null; birthYear?: number | null }

/** Birth years further apart than this are two people. Closer but not equal is a hint for a person, never a reason to fold two cards. */
export const NEAR_YEARS = 3

const surnames = (p: Who) => [p.surname, p.maidenName].map(foldText).filter(Boolean)
const known = (p: Who) => (p.sex === 'M' || p.sex === 'F' ? p.sex : '')

/** What rules a pair out whatever else matches: two sexes, or birth years too far apart. */
const apart = (a: Who, b: Who) => !!(known(a) && known(b) && known(a) !== known(b)) || !!(a.birthYear && b.birthYear && Math.abs(a.birthYear - b.birthYear) > NEAR_YEARS)
const differ = (a?: string | null, b?: string | null) => !!(foldText(a) && foldText(b) && foldText(a) !== foldText(b))

/**
 * `same`: given name and a surname agree, nothing contradicts, the birth years are equal or one is unknown: safe to treat
 * as one. `maybe`: it could be (years a little apart, a surname missing on either side): ask a person. null: two people.
 * Two cards called only "Anna" are a maybe whatever else agrees: half the wives of an old register are. Where people have one
 * name, equal years put the pair on the list of possible duplicates (`likeness`), and a person merges it.
 */
export function samePerson(a: Who, b: Who): 'same' | 'maybe' | null {
  const given = foldText(a.givenName)
  if (!given || given !== foldText(b.givenName) || differ(a.patronymic, b.patronymic) || apart(a, b)) return null
  const sa = surnames(a), sb = surnames(b)
  if (sa.length && sb.length && !sa.some((s) => sb.includes(s))) return null
  if (!sa.length || !sb.length) return 'maybe'
  return a.birthYear && b.birthYear && a.birthYear !== b.birthYear ? 'maybe' : 'same'
}

/**
 * How alike two cards are, and why, for the list of possible duplicates: wider than `samePerson`, as it also offers a
 * given name that only begins alike. Relatives never qualify: a father and son often share every name.
 */
export function likeness(a: Who & { deathYear?: number | null }, b: Who & { deathYear?: number | null }) {
  let score = 0
  const why: string[] = []
  if (apart(a, b) || differ(a.patronymic, b.patronymic)) return { score, why }
  if (surnames(a).some((s) => surnames(b).includes(s))) { score += 3; why.push('surname') }
  const ga = foldText(a.givenName), gb = foldText(b.givenName)
  if (ga && ga === gb) { score += 3; why.push('given name') }
  else if (ga.length > 2 && gb.length > 2 && (ga.startsWith(gb.slice(0, 3)) || gb.startsWith(ga.slice(0, 3)))) score += 1
  else if (ga && gb) score -= 2
  if (foldText(a.patronymic) && foldText(a.patronymic) === foldText(b.patronymic)) { score += 2; why.push('patronymic') }
  if (a.birthYear && b.birthYear) {
    if (a.birthYear === b.birthYear) { score += 3; why.push('birth year') } else score += 1
  }
  if (a.deathYear && a.deathYear === b.deathYear) { score += 1; why.push('death year') }
  return { score, why }
}
