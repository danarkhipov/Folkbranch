// Who goes into the file when one person's branch is printed (lib/graph/select.ts), and how the count of them reads.
import { describe, expect, it } from 'vitest'
import { branchOf, type Direction } from '../lib/graph/select'
import { translate } from '../lib/i18n'
import { Family } from '../lib/kinship'
import type { Graph } from '../lib/types'

// grand + gran → dad (with mum) → me (with wife) → son (with sons_wife) → baby; me also has a sister with a husband.
const parents: [string, string][] = [['grand', 'dad'], ['gran', 'dad'], ['dad', 'me'], ['mum', 'me'], ['dad', 'sis'], ['mum', 'sis'], ['me', 'son'], ['wife', 'son'], ['son', 'baby'], ['sons_wife', 'baby']]
const couples = [['grand', 'gran'], ['dad', 'mum'], ['me', 'wife'], ['son', 'sons_wife'], ['sis', 'husband']]
const family = new Family({
  persons: [...new Set([...parents.flat(), ...couples.flat()])].map((id) => ({ id, givenName: id, surname: '', sex: 'U' })),
  parentChild: parents.map(([parentId, childId], i) => ({ id: `p${i}`, parentId, childId, kind: 'birth', certainty: 'sure' })),
  unions: couples.map(([aId, bId], i) => ({ id: `u${i}`, aId, bId, kind: 'marriage' })),
} as unknown as Graph)
const branch = (direction: Direction, id = 'me') => branchOf(family, direction, id)

describe('a person\'s branch', () => {
  it('up is the person and their ancestors, without brothers, sisters or partners', () => {
    const up = branch('up')
    expect([...up.keep].sort()).toEqual(['dad', 'gran', 'grand', 'me', 'mum'])
    expect([up.ancestors, up.descendants, up.partners]).toEqual([4, 0, 0])
  })

  it('down takes descendants and the partners they had them with', () => {
    const down = branch('down')
    expect([...down.keep].sort()).toEqual(['baby', 'me', 'son', 'sons_wife', 'wife'])
    expect([down.ancestors, down.descendants, down.partners]).toEqual([0, 2, 2])
  })

  it('both: the three counts and the person add up to the people printed', () => {
    const both = branch('both')
    expect(1 + both.ancestors + both.descendants + both.partners).toBe(both.keep.size)
    expect(both.keep.size).toBe(9)
    expect(both.keep.has('sis')).toBe(false)
  })

  it('says one person as one, in every plural the language has', () => {
    const count = (lang: 'en' | 'ru', n: number) => translate(lang, '{count} people', { count: n })
    expect(count('en', 1)).toBe('1 person')
    expect([1, 2, 7, 21, 36].map((n) => count('ru', n))).toEqual(['1 человек', '2 человека', '7 человек', '21 человек', '36 человек'])
  })
})
