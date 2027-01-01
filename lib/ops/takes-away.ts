// What an ordinary edit would take away besides what it writes: an item left out of a list, a person's line left out of an
// entry, most of a page. Whoever may add and change may not always delete unasked, so an operation that can drop something
// says here what it would drop as things stand, and `dispatch` and the assistant's question then treat the call as the
// deletion it is (`Def.takes`). Clearing a plain text field is an edit: it is one value, shown as it was in the history.
import { pageLines, pageWeight, diffLines, GUARDED_WEIGHT } from '../page-text'
import type { Action } from '../access/policy'
import type { Claim, Fact } from '../types'

/** The line of lib/access/policy.ts a call turns out to be, and what goes, by name, for whoever is asked to allow it. */
export interface Taken { as: Action; what: string[] }
export const taken = (as: Action, what: string[]): Taken | undefined => (what.length ? { as, what } : undefined)

/** The items of `was` that nothing in `now` stands for, by the first test that finds one. An item of `now` stands for one only. */
export function pairUp<T>(was: readonly T[], now: readonly T[], ...same: ((a: T, b: T) => boolean)[]) {
  let lost = [...was]
  const left = [...now], kept: [T, T][] = []
  for (const test of same) lost = lost.filter((a) => {
    const i = left.findIndex((b) => test(a, b))
    if (i >= 0) kept.push([a, left.splice(i, 1)[0]])
    return i < 0
  })
  return { lost, kept }
}

/** Who and what one fact would lose: a participant, a field of its kind. */
export function lostInFact(was: Fact, now: Fact): string[] {
  const { lost } = pairUp(was.people ?? [], now.people ?? [], (a, b) => !!a.personId && a.personId === b.personId, (a, b) => !a.personId && a.name === b.name)
  return [...lost.map((p) => [p.role, p.name].filter(Boolean).join(': ')), ...Object.entries(was.fields ?? {}).filter(([k, v]) => v && now.fields?.[k] === undefined).map(([k, v]) => `${k}: ${v}`)]
}

const words = (f: Fact) => [f.kind, f.date, f.place, f.note]
const nameOf = (f: Fact) => words(f).slice(0, 2).filter(Boolean).join(' ')

interface Card { facts: Fact[]; tags: string[]; claims: Claim[] }
/** The lists of a card an agent's edit reaches. `keys`: the id a tool addresses each fact of `was` by (factKeys). */
export function lostOnCard(was: Card, now: Card, keys: string[]): string[] {
  const facts = pairUp(was.facts.map((f, i) => ({ f, id: keys[i] })), now.facts.map((f) => ({ f, id: f.id ?? '' })),
    (a, b) => a.id === b.id, (a, b) => words(a.f).join('\n') === words(b.f).join('\n'))
  return [
    ...facts.lost.map((x) => nameOf(x.f)),
    // A fact with every word taken out of it is gone, whatever its id says.
    ...facts.kept.flatMap(([a, b]) => (words(a.f).some(Boolean) && !words(b.f).some((w) => w?.trim()) ? [nameOf(a.f)] : lostInFact(a.f, b.f))),
    ...pairUp(was.tags, now.tags, (a, b) => a === b).lost,
    ...pairUp(was.claims, now.claims, (a, b) => a.id === b.id, (a, b) => a.field === b.field && a.value === b.value).lost.map((c) => c.value),
  ]
}

/** The first lines a page would lose, when the new text keeps less than half of a page that holds something. */
export function lostFromPage(was: unknown, now: unknown): string[] {
  const held = pageWeight(was)
  if (held < GUARDED_WEIGHT || pageWeight(now) * 2 >= held) return []
  const gone = diffLines(pageLines(was), pageLines(now)).filter((l) => l.kind === 'mine' && l.text.trim()).map((l) => l.text.trim())
  return gone.length ? gone.map((l) => (l.length > 80 ? `${l.slice(0, 80)}…` : l)) : ['…']
}
