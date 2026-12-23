// Relationship lines between two people: the catalogue's integrity and the pure rules (direction, who sees what, merging).
// Invented people only.
import { describe, expect, it } from 'vitest'
import { MARKER_COLORS } from '../lib/genogram'
import {
  normaliseTie, TIE_CATEGORIES, tieDirectionWords, tieKinds, tieOther, tieRules, TIES, tieShownToReaders, tieYears, uniteTies,
  type TieKindRow, type TieMid,
} from '../lib/genogram-ties'
import type { Tie } from '../lib/types'

const MIDS: TieMid[] = ['bars2', 'bar1', 'bars-circle', 'cross', 'diamond', 'dot', 'coin', 'plus', 'star', 'target']
const tie = (more: Partial<Tie> = {}): Tie => ({ id: 't1', aId: 'a', bId: 'b', kind: 'conflict', direction: 'mutual', ...more })
const rules = tieRules([])
const dead = { living: false }, living = { living: true }
const people = (a = dead, b = dead) => new Map([['a', a], ['b', b]])
const shown = (t: Partial<Tie>, opts: { unseen?: string[]; a?: { living: boolean }; b?: { living: boolean } } = {}) =>
  tieShownToReaders({ aId: 'a', bId: 'b', kind: 'conflict', ...t }, new Set(opts.unseen ?? []), people(opts.a, opts.b), rules)

describe('the catalogue of relationship lines', () => {
  it('has 40 kinds with their own ids, in known categories', () => {
    expect(TIES).toHaveLength(40)
    expect(new Set(TIES.map((t) => t.id)).size).toBe(TIES.length)
    expect(new Set(TIE_CATEGORIES.map((c) => c.id)).size).toBe(TIE_CATEGORIES.length)
    for (const t of TIES) expect(TIE_CATEGORIES.map((c) => c.id), t.id).toContain(t.category)
    for (const c of TIE_CATEGORIES) expect(TIES.some((t) => t.category === c.id), c.id).toBe(true)
  })
  it('colours every category from the marker palette', () => {
    for (const c of TIE_CATEGORIES) expect(MARKER_COLORS, c.id).toContain(c.color)
  })
  it('keeps abuse and the parent-child kinds hidden from readers by default', () => {
    for (const t of TIES.filter((x) => x.category === 'harm' || x.category === 'parenting')) expect(t.sensitive, t.id).toBe(true)
    expect(TIES.filter((t) => t.sensitive)).toHaveLength(18)
    expect(TIES.some((t) => t.sensitiveWhileLiving)).toBe(false)
  })
  it('describes each line with the drawing vocabulary and nothing else', () => {
    for (const { id, line } of TIES) {
      expect([1, 2, 3], id).toContain(line.rails)
      expect(['solid', 'dotted', 'dashed'], id).toContain(line.dash)
      expect(typeof line.zigzag, id).toBe('boolean')
      if (line.mid) expect(MIDS, id).toContain(line.mid)
      if (line.head) expect(['arrow', 'open', 'both'], id).toContain(line.head)
      if (line.width !== undefined) expect(line.width, id).toBeGreaterThan(0)
      expect(Object.keys(line).filter((k) => !['rails', 'dash', 'zigzag', 'mid', 'head', 'width'].includes(k)), id).toEqual([])
    }
  })
  it('gives each direction rule a line that fits it', () => {
    for (const t of TIES) {
      expect(['none', 'required', 'optional'], t.id).toContain(t.direction)
      // A kind that always runs one way, or may, has an end to draw; a mutual one shows a head only when it points both ways.
      if (t.direction !== 'none') expect(t.line.head, t.id).toMatch(/^(arrow|open)$/)
      else expect(t.line.head ?? 'both', t.id).toBe('both')
    }
  })
  it('gives each kind a plain character and words in English', () => {
    expect(new Set(TIES.map((t) => t.glyph)).size).toBe(TIES.length)
    for (const t of TIES) { expect(t.glyph.length, t.id).toBeGreaterThan(0); expect(t.label.trim(), t.id).not.toBe(''); expect(t.description.trim(), t.id).not.toBe('') }
    expect(new Set(TIES.map((t) => t.label)).size).toBe(TIES.length)
  })
  it('matches the plan for a few kinds', () => {
    const by = (id: string) => TIES.find((t) => t.id === id)!
    expect(by('fused').line).toMatchObject({ rails: 3, zigzag: false })
    expect(by('fused-conflict').line).toMatchObject({ rails: 3, zigzag: true })
    expect(by('hostile').line.width).toBe(2.4)
    expect(by('cut-off')).toMatchObject({ direction: 'optional', sensitive: true, line: { rails: 1, mid: 'bars2' } })
    expect(by('codependence').line.head).toBe('both')
    expect(by('dependence').direction).toBe('required')
    expect(by('friendship').direction).toBe('none')
    expect(by('friendship').sensitive).toBeFalsy()
  })
})

describe('tieKinds', () => {
  it('lists the catalogue in order, none hidden', () => {
    const kinds = tieKinds([])
    expect(kinds.map((k) => k.id)).toEqual(TIES.map((t) => t.id))
    expect(kinds.every((k) => k.builtin && !k.hidden)).toBe(true)
    expect(kinds.find((k) => k.id === 'conflict')).toMatchObject({ color: 'brick', category: 'conflict', position: 7 })
  })
  it('hides a catalogue kind by a row with the tie: prefix, and ignores other rows', () => {
    const rows: TieKindRow[] = [
      { id: 'tie:rivalry', builtin: true, hidden: true, sensitive: false },
      { id: 'rivalry', builtin: true, hidden: true, sensitive: false },
      { id: 'tie:conflict', builtin: true, hidden: false, sensitive: false },
    ]
    expect(tieKinds(rows).filter((k) => k.hidden).map((k) => k.id)).toEqual(['rivalry'])
  })
  it('puts the archive\'s own kinds after the catalogue', () => {
    const own: TieKindRow = { id: 'custom:godparent', builtin: false, hidden: false, sensitive: true, label: 'Godparent', category: 'social', position: 0 }
    const kinds = tieKinds([own])
    expect(kinds).toHaveLength(TIES.length + 1)
    expect(kinds.at(-1)).toMatchObject({ id: 'custom:godparent', builtin: false, label: 'Godparent', color: 'sky', sensitive: true })
    expect(tieRules([own]).known('custom:godparent')).toBe(true)
    expect(tieRules([own]).sensitive.has('custom:godparent')).toBe(true)
  })
})

describe('normaliseTie', () => {
  it('turns B towards A round: the ends swap and the tie runs forward', () => {
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'care', direction: 'backward' })).toEqual({ aId: 'b', bId: 'a', kind: 'care', direction: 'forward' })
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'cut-off', direction: 'backward' })).toMatchObject({ aId: 'b', bId: 'a', direction: 'forward' })
  })
  it('keeps what it is not asked to change, and the rest of the tie', () => {
    const t = { id: 'x', aId: 'a', bId: 'b', kind: 'cut-off', direction: 'forward' as const, note: 'n' }
    expect(normaliseTie(t)).toEqual(t)
    expect(normaliseTie({ ...t, direction: 'mutual' })).toMatchObject({ aId: 'a', bId: 'b', direction: 'mutual', note: 'n' })
  })
  it('forces a kind that is always mutual to mutual, whatever was asked, without swapping', () => {
    for (const direction of ['forward', 'backward', 'mutual'] as const)
      expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'friendship', direction })).toEqual({ aId: 'a', bId: 'b', kind: 'friendship', direction: 'mutual' })
  })
  it('forces a kind that always runs one way to forward, even when mutual or unset was asked', () => {
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'physical-abuse', direction: 'mutual' }).direction).toBe('forward')
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'physical-abuse' })).toMatchObject({ aId: 'a', bId: 'b', direction: 'forward' })
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'physical-abuse', direction: 'backward' })).toMatchObject({ aId: 'b', bId: 'a', direction: 'forward' })
  })
  it('leaves an optional kind mutual when unset, and takes the rule of an own kind from the caller', () => {
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'love' }).direction).toBe('mutual')
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'custom:x', direction: 'backward' }, 'optional')).toMatchObject({ aId: 'b', bId: 'a', direction: 'forward' })
    expect(normaliseTie({ aId: 'a', bId: 'b', kind: 'custom:x', direction: 'forward' }, 'none').direction).toBe('mutual')
  })
  it('does not change its argument', () => {
    const t = { aId: 'a', bId: 'b', kind: 'care', direction: 'backward' as const }
    normaliseTie(t)
    expect(t).toEqual({ aId: 'a', bId: 'b', kind: 'care', direction: 'backward' })
  })
})

describe('tieShownToReaders', () => {
  it('shows an ordinary tie between two people readers see', () => {
    expect(shown({})).toBe(true)
    expect(shown({}, { a: living, b: living })).toBe(true)
  })
  it('hides it when either end is one they cannot see, or is not in the list', () => {
    expect(shown({}, { unseen: ['a'] })).toBe(false)
    expect(shown({}, { unseen: ['b'] })).toBe(false)
    expect(tieShownToReaders({ aId: 'a', bId: 'z', kind: 'conflict' }, new Set(), people(), rules)).toBe(false)
  })
  it('hides a sensitive kind unless an editor shows it on purpose', () => {
    expect(shown({ kind: 'physical-abuse' })).toBe(false)
    expect(shown({ kind: 'physical-abuse', visibility: 'readers' })).toBe(true)
    expect(shown({ kind: 'affair' }, { a: living })).toBe(false)
  })
  it('lets an editor keep an ordinary tie back', () => {
    expect(shown({ visibility: 'editors' })).toBe(false)
    expect(shown({ kind: 'physical-abuse', visibility: 'editors' })).toBe(false)
  })
  it('never lets "readers" past an unseen end, or an unknown kind', () => {
    expect(shown({ visibility: 'readers' }, { unseen: ['a'] })).toBe(false)
    expect(shown({ kind: 'no-such-kind' })).toBe(false)
    expect(shown({ kind: 'no-such-kind', visibility: 'readers' })).toBe(false)
  })
  it('hides a kind sensitive while people live until both are dead', () => {
    const own = tieRules([{ id: 'custom:x', builtin: false, hidden: false, sensitive: false }])
    own.whileLiving.add('custom:x')
    const ask = (a: { living: boolean }, b: { living: boolean }) => tieShownToReaders({ aId: 'a', bId: 'b', kind: 'custom:x' }, new Set(), people(a, b), own)
    expect(ask(dead, dead)).toBe(true)
    expect(ask(living, dead)).toBe(false)
    expect(ask(dead, living)).toBe(false)
  })
  it('takes the people as a list as well as a map', () => {
    expect(tieShownToReaders({ aId: 'a', bId: 'b', kind: 'conflict' }, new Set(), [{ id: 'a', living: false }, { id: 'b', living: true }], rules)).toBe(true)
    expect(tieShownToReaders({ aId: 'a', bId: 'b', kind: 'conflict' }, new Set(), [{ id: 'a', living: false }], rules)).toBe(false)
  })
})

describe('uniteTies', () => {
  it('makes the same kind, ends, direction and years one tie, and fills its gaps', () => {
    const out = uniteTies(
      [tie({ id: 'k', from: '1960', to: '1975', note: '' })],
      [tie({ id: 'n', from: '1960', to: '1975', note: 'Over the house', source: 'Aunt Vera', certainty: 'family' })],
    )
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ id: 'k', note: 'Over the house', source: 'Aunt Vera', certainty: 'family' })
  })
  it('treats a mutual tie as the same whichever way round its ends are written', () => {
    expect(uniteTies([tie({ aId: 'a', bId: 'b' })], [tie({ id: 'n', aId: 'b', bId: 'a' })])).toHaveLength(1)
  })
  it('keeps a tie that runs the other way, another kind, other years and other people apart', () => {
    const fwd = tie({ kind: 'care', direction: 'forward' })
    expect(uniteTies([fwd], [{ ...fwd, id: 'n', aId: 'b', bId: 'a' }])).toHaveLength(2)
    expect(uniteTies([tie()], [tie({ id: 'n', kind: 'rivalry' })])).toHaveLength(2)
    expect(uniteTies([tie({ from: '1960' })], [tie({ id: 'n', from: '1961' })])).toHaveLength(2)
    expect(uniteTies([tie()], [tie({ id: 'n', bId: 'c' })])).toHaveLength(2)
  })
  it('keeps two different notes as two ties, and the same note as one', () => {
    expect(uniteTies([tie({ note: 'one' })], [tie({ id: 'n', note: 'two' })])).toHaveLength(2)
    expect(uniteTies([tie({ note: 'one' })], [tie({ id: 'n', note: ' one ' })])).toHaveLength(1)
  })
  it('lets the stricter visibility win: editors, then the kind\'s own rule, then readers', () => {
    expect(uniteTies([tie({ visibility: 'readers' })], [tie({ id: 'n', visibility: 'editors' })])[0].visibility).toBe('editors')
    expect(uniteTies([tie({ visibility: 'editors' })], [tie({ id: 'n', visibility: 'readers' })])[0].visibility).toBe('editors')
    expect(uniteTies([tie({ visibility: 'readers' })], [tie({ id: 'n' })])[0].visibility).toBeUndefined()
    expect(uniteTies([tie()], [tie({ id: 'n', visibility: 'readers' })])[0].visibility).toBeUndefined()
    expect(uniteTies([tie({ visibility: 'readers' })], [tie({ id: 'n', visibility: 'readers' })])[0].visibility).toBe('readers')
  })
  it('changes neither list it is given', () => {
    const keep = [tie({ note: '' })], add = [tie({ id: 'n', note: 'x' })]
    uniteTies(keep, add)
    expect(keep[0].note).toBe('')
    expect(add).toEqual([tie({ id: 'n', note: 'x' })])
  })
})

describe('years and direction words', () => {
  it('writes years like a marker\'s', () => {
    expect(tieYears({ from: '1960', to: '1975' })).toBe('1960–1975')
    expect(tieYears({ from: '1960', to: '1960' })).toBe('1960')
    expect(tieYears({ from: '1960' })).toBe('1960–')
    expect(tieYears({ to: '1975' })).toBe('–1975')
    expect(tieYears({})).toBe('')
  })
  it('points from the person whose card it is', () => {
    expect(tieDirectionWords({ aId: 'a', bId: 'b', direction: 'forward' }, 'a')).toBe('→')
    expect(tieDirectionWords({ aId: 'a', bId: 'b', direction: 'forward' }, 'b')).toBe('←')
    expect(tieDirectionWords({ aId: 'a', bId: 'b', direction: 'mutual' }, 'a')).toBe('↔\uFE0E')
    expect(tieDirectionWords({ aId: 'a', bId: 'b', direction: 'mutual' }, 'b')).toBe('↔\uFE0E')
  })
  it('names the other end of a tie', () => {
    expect(tieOther({ aId: 'a', bId: 'b' }, 'a')).toBe('b')
    expect(tieOther({ aId: 'a', bId: 'b' }, 'b')).toBe('a')
    expect(tieOther({ aId: 'a', bId: 'b' }, 'c')).toBeNull()
  })
})
