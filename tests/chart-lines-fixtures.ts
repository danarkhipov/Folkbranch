// Families for measuring how straight the chart's lines are (tests/chart-lines-metrics.ts, scripts/chart-lines-metrics.ts).
// Each has a shape that used to leave a line stepping sideways: remarriages, many children, cousins marrying, one parent,
// adopted children, branches of very different sizes.
import type { Graph, Person } from '../lib/types'

type Kind = 'birth' | 'adopted' | 'foster'
const person = (id: string, sex: Person['sex'], birthYear: number | null) => ({ id, sex, birthYear, givenName: id, surname: '' }) as unknown as Person

/** Like tests/layout-quality.ts buildGraph, with the kind of each parent link. */
export function graphOf(people: [string, Person['sex'], number?][], parents: [string, string, Kind?][], unions: [string, string][]): Graph {
  return {
    persons: people.map(([id, sex, y]) => person(id, sex, y ?? null)),
    parentChild: parents.map(([parentId, childId, kind], i) => ({ id: `l${i}`, parentId, childId, kind: kind ?? 'birth', certainty: 'family' })),
    unions: unions.map(([aId, bId], i) => ({ id: `u${i}`, aId, bId, kind: 'marriage' })),
  } as unknown as Graph
}

export interface Knobs {
  /** Chance that a married child marries again (with children from both marriages). */
  remarry: number
  /** Children per couple: from 1 up to this. */
  maxKids: number
  /** Chance that two unmarried cousins marry each other. */
  cousins: number
  /** Chance that a child has one known parent only. */
  oneParent: number
  /** Chance that a child is adopted. */
  adopted: number
  /** Chance that a child marries and has a family of their own. */
  marry: number
}
export const DEFAULT_KNOBS: Knobs = { remarry: 0.12, maxKids: 5, cousins: 0.08, oneParent: 0.08, adopted: 0.05, marry: 0.6 }

/** A seeded family of about `size` people with the given shape. */
export function variedFamily(seed: number, size: number, knobs: Partial<Knobs> = {}): Graph {
  const k = { ...DEFAULT_KNOBS, ...knobs }
  let s = seed >>> 0
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
  const people: [string, Person['sex'], number?][] = [], parents: [string, string, Kind?][] = [], unions: [string, string][] = []
  const add = (y: number, sex: Person['sex'] = rnd() < 0.5 ? 'M' : 'F') => { const id = `p${people.length}`; people.push([id, sex, y]); return id }
  const sexOf = new Map<string, Person['sex']>()
  const grand = new Map<string, string>() // child -> the couple they come from, to find cousins
  type Couple = { a: string; b: string | null; y: number }
  const queue: Couple[] = []
  const wed = (a: string, y: number) => {
    const b = add(y + 1, sexOf.get(a) === 'M' ? 'F' : 'M'); sexOf.set(b, people.at(-1)![1])
    unions.push(sexOf.get(a) === 'M' ? [a, b] : [b, a]); queue.push({ a, b, y })
  }
  const roots = 1 + Math.floor(size / 150)
  for (let i = 0; i < roots; i++) { const a = add(1750 + i * 7, 'M'); sexOf.set(a, 'M'); wed(a, 1750 + i * 7) }
  const singles: { id: string; from: string; y: number }[] = []
  while (people.length < size) {
    // A family that ran out of couples goes on through someone who had stayed single.
    if (!queue.length) { const x = singles.shift(); if (!x) break; wed(x.id, x.y) }
    const c = queue.shift()!
    const n = 1 + Math.floor(rnd() ** 1.4 * k.maxKids)
    for (let j = 0; j < n && people.length < size; j++) {
      const y = c.y + 25 + j * 2
      const kid = add(y); sexOf.set(kid, people.at(-1)![1])
      const kind: Kind = rnd() < k.adopted ? 'adopted' : 'birth'
      const one = !c.b || rnd() < k.oneParent
      parents.push([one && rnd() < 0.5 && c.b ? c.b : c.a, kid, kind])
      if (!one && c.b) parents.push([c.b, kid, kind])
      grand.set(kid, `${c.a}|${c.b}`)
      if (rnd() < k.marry) {
        wed(kid, y)
        if (rnd() < k.remarry) wed(kid, y + 6)
      } else singles.push({ id: kid, from: `${c.a}|${c.b}`, y })
    }
    // Cousins: two unmarried grandchildren of one couple, from different parents, marry.
    if (singles.length > 3 && rnd() < k.cousins) {
      const x = singles.shift()!
      const w = singles.find((o) => o.from !== x.from && Math.abs(o.y - x.y) < 15 && sexOf.get(o.id) !== sexOf.get(x.id))
      if (w) { singles.splice(singles.indexOf(w), 1); unions.push(sexOf.get(x.id) === 'M' ? [x.id, w.id] : [w.id, x.id]); queue.push({ a: x.id, b: w.id, y: x.y }) }
    }
  }
  return graphOf(people, parents, unions)
}

/** A man married three times and a woman married twice, each marriage with children, the children with families. */
export function manyMarriages(): Graph {
  const P: [string, Person['sex'], number?][] = [
    ['gf', 'M', 1870], ['gm', 'F', 1872],
    ['ivan', 'M', 1900], ['w1', 'F', 1902], ['w2', 'F', 1905], ['w3', 'F', 1910],
    ['anna', 'F', 1903], ['h1', 'M', 1900], ['h2', 'M', 1904],
    ['a1', 'M', 1925], ['a2', 'F', 1927], ['b1', 'M', 1930], ['c1', 'F', 1935], ['c2', 'M', 1937], ['c3', 'F', 1939],
    ['d1', 'F', 1926], ['d2', 'M', 1929], ['e1', 'M', 1933],
    ['a1w', 'F', 1926], ['a1k', 'M', 1950], ['a1k2', 'F', 1953], ['c2w', 'F', 1938], ['c2k', 'F', 1960],
  ]
  const kids = (ps: string[], cs: string[]) => cs.flatMap((c) => ps.map((p): [string, string] => [p, c]))
  return graphOf(P, [
    ...kids(['gf', 'gm'], ['ivan', 'anna']),
    ...kids(['ivan', 'w1'], ['a1', 'a2']), ...kids(['ivan', 'w2'], ['b1']), ...kids(['ivan', 'w3'], ['c1', 'c2', 'c3']),
    ...kids(['h1', 'anna'], ['d1', 'd2']), ...kids(['h2', 'anna'], ['e1']),
    ...kids(['a1', 'a1w'], ['a1k', 'a1k2']), ...kids(['c2', 'c2w'], ['c2k']),
  ], [['gf', 'gm'], ['ivan', 'w1'], ['ivan', 'w2'], ['ivan', 'w3'], ['h1', 'anna'], ['h2', 'anna'], ['a1', 'a1w'], ['c2', 'c2w']])
}

/** First cousins marry: two brothers' children, with their own children, and in-laws on both sides. */
export function cousinMarriage(): Graph {
  const P: [string, Person['sex'], number?][] = [
    ['g', 'M', 1850], ['gw', 'F', 1852],
    ['s1', 'M', 1875], ['s1w', 'F', 1877], ['s2', 'M', 1878], ['s2w', 'F', 1880], ['d', 'F', 1881], ['dh', 'M', 1879],
    ['x', 'M', 1900], ['x2', 'F', 1902], ['y', 'F', 1903], ['y2', 'M', 1905], ['z', 'M', 1904], ['z2', 'F', 1906],
    ['k1', 'M', 1925], ['k2', 'F', 1927], ['k3', 'M', 1930], ['zw', 'F', 1905], ['zk', 'F', 1930],
  ]
  const kids = (ps: string[], cs: string[]) => cs.flatMap((c) => ps.map((p): [string, string] => [p, c]))
  return graphOf(P, [
    ...kids(['g', 'gw'], ['s1', 's2', 'd']),
    ...kids(['s1', 's1w'], ['x', 'x2']), ...kids(['s2', 's2w'], ['y', 'y2']), ...kids(['dh', 'd'], ['z', 'z2']),
    ...kids(['x', 'y'], ['k1', 'k2', 'k3']), ...kids(['z', 'zw'], ['zk']),
  ], [['g', 'gw'], ['s1', 's1w'], ['s2', 's2w'], ['dh', 'd'], ['x', 'y'], ['z', 'zw']])
}
