// The editors' helpers for relationship lines: which way a tie runs from either end, the ways a kind allows, a card's
// ties in order, the sample of a line, and the marker kinds that point to a tie. Invented people only.
import { describe, expect, it } from 'vitest'
import { MARKERS } from '../lib/genogram'
import { tieDef, TIES } from '../lib/genogram-ties'
import { fitWay, MARKER_TIE_HINT, nextWay, swatchOf, tieHiddenFromReaders, tiesBetween, tiesOf, tieWays, wayAsStored, wayFrom } from '../lib/tie-edit'
import type { Tie } from '../lib/types'

const tie = (more: Partial<Tie> = {}): Tie => ({ id: 't1', aId: 'a', bId: 'b', kind: 'conflict', direction: 'mutual', ...more })

describe('ways a tie runs', () => {
  it('offers what the kind allows', () => {
    expect(tieWays('none')).toEqual([])
    expect(tieWays('required')).toEqual(['forward', 'backward'])
    expect(tieWays('optional')).toEqual(['forward', 'backward', 'mutual'])
    expect(tieWays(undefined)).toEqual(['forward', 'backward', 'mutual'])
  })
  it('fits a way to a kind', () => {
    expect(fitWay('forward', 'none')).toBe('mutual')
    expect(fitWay('mutual', 'required')).toBe('forward')
    expect(fitWay('backward', 'required')).toBe('backward')
    expect(fitWay('mutual', 'optional')).toBe('mutual')
  })
  it('turns round through the allowed ways', () => {
    expect(nextWay('forward', 'required')).toBe('backward')
    expect(nextWay('backward', 'required')).toBe('forward')
    expect(nextWay('backward', 'optional')).toBe('mutual')
    expect(nextWay('mutual', 'optional')).toBe('forward')
    expect(nextWay('forward', 'none')).toBe('mutual')
  })
  it('reads a stored tie from either end and back', () => {
    const t = tie({ direction: 'forward' })
    expect(wayFrom(t, 'a')).toBe('forward')
    expect(wayFrom(t, 'b')).toBe('backward')
    expect(wayFrom(tie(), 'b')).toBe('mutual')
    expect(wayAsStored('forward', 'b', t)).toBe('backward')
    expect(wayAsStored('backward', 'b', t)).toBe('forward')
    expect(wayAsStored('forward', 'a', t)).toBe('forward')
    expect(wayAsStored('mutual', 'b', t)).toBe('mutual')
  })
})

describe('a card\'s ties', () => {
  const list = [
    tie({ id: '1', kind: 'friendship', from: '1950' }),
    tie({ id: '2', kind: 'conflict', from: '1970' }),
    tie({ id: '3', kind: 'conflict', aId: 'c', bId: 'a', from: '~1960' }),
    tie({ id: '4', aId: 'b', bId: 'c' }),
  ]
  const order = (k: string) => TIES.findIndex((t) => t.id === k)
  it('keeps the person\'s own, by kind then year', () => {
    expect(tiesOf(list, 'a', order).map((t) => t.id)).toEqual(['3', '2', '1'])
    expect(tiesOf(undefined, 'a')).toEqual([])
  })
  it('finds the ties between two people either way round', () => {
    expect(tiesBetween(list, 'a', 'c').map((t) => t.id)).toEqual(['3'])
    expect(tiesBetween(list, 'b', 'a').map((t) => t.id)).toEqual(['1', '2'])
  })
})

describe('the sample of a line', () => {
  it('draws one stroke per rail and valid paths', () => {
    for (const t of TIES) {
      const s = swatchOf(t.line, 'forward')
      expect(s.strokes).toHaveLength(t.line.rails)
      for (const d of [...s.strokes.map((x) => x.d), ...s.fills, ...s.outlines]) expect(d).toMatch(/^M[-\d. ]+[MLHVaZ\d. -]*$/)
    }
  })
  it('puts arrowheads where the tie points', () => {
    const care = tieDef('care')!.line
    expect(swatchOf(care, 'forward').fills).toHaveLength(1)
    expect(swatchOf(care, 'forward').fills[0]).toMatch(/L26\.5 5L/)
    expect(swatchOf(care, 'backward').fills[0]).toMatch(/L1\.5 5L/)
    expect(swatchOf(tieDef('love')!.line, 'mutual').fills).toHaveLength(1) // the dot, no head
    expect(swatchOf(tieDef('codependence')!.line, 'mutual').fills).toHaveLength(2)
    expect(swatchOf(tieDef('patronage')!.line, 'forward').outlines).toHaveLength(1)
  })
  it('dashes dotted and dashed kinds', () => {
    expect(swatchOf(tieDef('distant')!.line, 'mutual').strokes[0].dash).toBe('1 2')
    expect(swatchOf(tieDef('rivalry')!.line, 'mutual').strokes[0].dash).toBe('3 2')
    expect(swatchOf(tieDef('close')!.line, 'mutual').strokes[0].dash).toBeUndefined()
  })
})

it('says whether readers miss a tie', () => {
  const plain = { sensitive: false, sensitiveWhileLiving: false }, secret = { sensitive: true, sensitiveWhileLiving: false }, alive = { sensitive: false, sensitiveWhileLiving: true }
  expect(tieHiddenFromReaders({}, plain, true)).toBe(false)
  expect(tieHiddenFromReaders({}, secret, false)).toBe(true)
  expect(tieHiddenFromReaders({ visibility: 'readers' }, secret, false)).toBe(false)
  expect(tieHiddenFromReaders({ visibility: 'editors' }, plain, false)).toBe(true)
  expect(tieHiddenFromReaders({}, alive, true)).toBe(true)
  expect(tieHiddenFromReaders({}, alive, false)).toBe(false)
  expect(tieHiddenFromReaders({}, undefined, false)).toBe(true)
})

it('points overlapping person markers to tie kinds that exist', () => {
  for (const [marker, kind] of Object.entries(MARKER_TIE_HINT)) {
    expect(MARKERS.some((m) => m.id === marker)).toBe(true)
    expect(tieDef(kind)).toBeTruthy()
  }
})

it('locks a line of a kind this archive does not know, whatever was chosen: the server hides it', () => {
  expect(tieHiddenFromReaders({ visibility: 'readers' }, undefined, false)).toBe(true)
})
