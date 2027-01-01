// The fan's generations and its ring guard. Invented people only.
import { describe, expect, it } from 'vitest'
import { FAN_MAX_RINGS, fanBranches, fanGenerations, fanSlots } from '../lib/graph/fan-slots'
import type { Graph, ParentLink, Person } from '../lib/types'

const person = (id: string, sex: Person['sex'] = 'U'): Person => ({ id, givenName: id, surname: 'Тест', maidenName: '', patronymic: '', otherNames: '', sex, birthDate: '', birthYear: null, birthPlace: '', deathDate: '', deathYear: null, deathPlace: '', living: false, certainty: 'documented', avatarMediaId: null, avatarCrop: null, updatedAt: 0, tags: [], facts: [], sources: [], claims: [] })
const link = (parentId: string, childId: string, kind: ParentLink['kind'] = 'birth'): ParentLink => ({ id: `${parentId}>${childId}:${kind}`, parentId, childId, kind, certainty: 'documented' })
const graph = (persons: Person[], links: ParentLink[]): Graph => ({ persons, parentChild: links, unions: [] })

describe('fanGenerations: a long chain', () => {
  // c0 is the child of c1, c1 of c2, and so on: 1000 ancestors above c0.
  const ids = Array.from({ length: 1001 }, (_, i) => `c${i}`)
  const chain = graph(ids.map((id) => person(id, 'M')), ids.slice(0, -1).map((id, i) => link(ids[i + 1], id)))

  it('walks 1000 generations above the root, one person per list', () => {
    const out = fanGenerations('c0', chain)
    const window = fanBranches(out, chain, 995, 1000)
    expect(window).toEqual(['c995'])
    expect(fanSlots(window[0], chain, 5).at(-1)?.[0]?.id).toBe('c1000')
    expect(out).toHaveLength(1001)
    expect(out.every((g) => g.length === 1)).toBe(true)
    expect(out[0]).toEqual(['c0'])
    expect(out[1000]).toEqual(['c1000'])
  })
  it('stops at the limit, inclusive of it', () => {
    expect(fanGenerations('c0', chain, 999)).toHaveLength(1000)
    expect(fanGenerations('c0', chain, 999).at(-1)).toEqual(['c999'])
    expect(fanGenerations('c0', chain, 1)).toEqual([['c0'], ['c1']])
  })
  it('stops at the end of the chain even with a larger limit', () => {
    expect(fanGenerations('c500', chain, 5000)).toHaveLength(501)
  })
})

describe('fanGenerations: a full tree of ten generations', () => {
  // g0_0 is the root; every person of generation g has a father and a mother in generation g+1: 2**g people, 2047 in all.
  const persons: Person[] = [person('g0_0')]
  const links: ParentLink[] = []
  for (let g = 0; g < 10; g++) {
    for (let i = 0; i < 2 ** g; i++) {
      const father = `g${g + 1}_${2 * i}`
      const mother = `g${g + 1}_${2 * i + 1}`
      persons.push(person(father, 'M'), person(mother, 'F'))
      links.push(link(father, `g${g}_${i}`), link(mother, `g${g}_${i}`))
    }
  }
  const tree = graph(persons, links)

  it('gives 2**g people in each generation and stops after the tenth', () => {
    const out = fanGenerations('g0_0', tree)
    expect(out.map((g) => g.length)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024])
    expect(new Set(out.flat()).size).toBe(2047)
  })
  it('agrees with fanSlots, generation by generation', () => {
    const out = fanGenerations('g0_0', tree)
    const slots = fanSlots('g0_0', tree, 10)
    expect(slots.map((level) => level.map((p) => p?.id))).toEqual(out)
  })
  it('keeps fanSlots as it was for the window of five rings', () => {
    expect(fanSlots('g0_0', tree, 5).map((level) => level.length)).toEqual([1, 2, 4, 8, 16, 32])
  })
})

describe('fanGenerations: repeats and shortest distance', () => {
  it('lists a person once, in the nearest generation', () => {
    // a is the father of k and also the father of k's mother m: a is one generation away, not two.
    const g = graph([person('k'), person('a', 'M'), person('m', 'F')], [link('a', 'k'), link('m', 'k'), link('a', 'm')])
    expect(fanGenerations('k', g)).toEqual([['k'], ['a', 'm']])
  })
  it('lists a shared grandparent once', () => {
    const g = graph(
      [person('k'), person('f', 'M'), person('m', 'F'), person('gp', 'M')],
      [link('f', 'k'), link('m', 'k'), link('gp', 'f'), link('gp', 'm')],
    )
    expect(fanGenerations('k', g)).toEqual([['k'], ['f', 'm'], ['gp']])
  })
})

describe('fanGenerations: gaps and unknown people', () => {
  it('leaves out a missing father and keeps the mother line', () => {
    const g = graph([person('k'), person('m', 'F'), person('gm', 'M')], [link('m', 'k'), link('gm', 'm')])
    expect(fanGenerations('k', g)).toEqual([['k'], ['m'], ['gm']])
  })
  it('skips a parent link to a person who is not in the graph', () => {
    const g = graph([person('k'), person('f', 'M')], [link('ghost', 'k'), link('f', 'k')])
    expect(fanGenerations('k', g)).toEqual([['k'], ['f']])
  })
  it('keeps a later generation when an earlier one has an empty side', () => {
    const g = graph(
      [person('k'), person('f', 'M'), person('m', 'F'), person('mm', 'M')],
      [link('f', 'k'), link('m', 'k'), link('mm', 'm')],
    )
    const generations = fanGenerations('k', g)
    expect(fanBranches(generations, g, 1, 2)).toEqual(['m'])
  })
  it('gives nothing for an unknown root', () => {
    expect(fanGenerations('nobody', graph([person('k')], []))).toEqual([])
  })
  it('gives only the root for a person with no known parents', () => {
    expect(fanGenerations('k', graph([person('k')], []))).toEqual([['k']])
  })
})

describe('fanGenerations: cycles', () => {
  it('ends when a parent is already listed', () => {
    const g = graph([person('a', 'M'), person('b', 'M')], [link('b', 'a'), link('a', 'b')])
    expect(fanGenerations('a', g)).toEqual([['a'], ['b']])
  })
  it('stops at a person who is their own parent', () => {
    expect(fanGenerations('s', graph([person('s', 'M')], [link('s', 's')]))).toEqual([['s']])
  })
  it('walks a three-person loop once around', () => {
    const g = graph([person('x', 'M'), person('y', 'M'), person('z', 'M')], [link('y', 'x'), link('z', 'y'), link('x', 'z')])
    expect(fanGenerations('x', g)).toEqual([['x'], ['y'], ['z']])
  })
  it('does not loop in fanSlots either', () => {
    const g = graph([person('x', 'M'), person('y', 'M')], [link('y', 'x'), link('x', 'y')])
    expect(fanSlots('x', g, 5)).toHaveLength(6)
  })
})

describe('the limit and the ring guard', () => {
  const root = graph([person('k')], [])

  it('gives only the root for a limit of 0 or less, and the default for NaN', () => {
    expect(fanGenerations('k', root, 0)).toEqual([['k']])
    expect(fanGenerations('k', root, -3)).toEqual([['k']])
    expect(fanGenerations('k', root, Number.NaN)).toEqual([['k']])
  })
  it('caps fanSlots at FAN_MAX_RINGS, whatever the input', () => {
    expect(fanSlots('k', root, 1e9)).toHaveLength(FAN_MAX_RINGS + 1)
    expect(fanSlots('k', root, Number.POSITIVE_INFINITY)).toHaveLength(FAN_MAX_RINGS + 1)
    const total = fanSlots('k', root, 1e9).reduce((n, level) => n + level.length, 0)
    expect(total).toBe(2 ** (FAN_MAX_RINGS + 1) - 1)
  })
  it('treats negative and NaN rings for fanSlots as 0 and 5', () => {
    expect(fanSlots('k', root, -4)).toHaveLength(1)
    expect(fanSlots('k', root, Number.NaN)).toHaveLength(6)
  })
})

it('terminates even if a link goes back to the root', () => {
  const g = graph([person('a'), person('b')], [link('a', 'b'), link('b', 'a')])
  expect(fanGenerations('a', g)).toEqual([['a'], ['b']])
})
