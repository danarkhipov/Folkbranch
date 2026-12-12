// A new range of dates may not end before it starts: relationship lines, markers on cards (also through add_marker). What
// older versions stored with the end before the start still loads, shows, exports and can have its other fields changed.
// Invented people only.
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import type { OpError } from '../lib/op-error'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const KEY = 'The end is before the start'

let people: typeof import('../lib/ops/people')
let ties: typeof import('../lib/ops/ties')
let db: typeof import('../lib/db')
let reg: typeof import('../lib/ops/registry')
const id = { a: '', b: '' }
const fails = (f: () => unknown) => { try { f() } catch (e) { return [(e as OpError).status, (e as Error).message] } return null }

beforeAll(async () => {
  people = await import('../lib/ops/people')
  ties = await import('../lib/ops/ties')
  db = await import('../lib/db')
  reg = await import('../lib/ops/registry')
  id.a = people.createPerson(owner, { givenName: 'Ilse', surname: 'Marchbanks', birthDate: '1900', living: false, deathDate: '1980' }).id
  id.b = people.createPerson(owner, { givenName: 'Otto', surname: 'Marchbanks', birthDate: '1902', living: false, deathDate: '1985' }).id
})

describe('a new range', () => {
  it('a tie that ends before it starts is refused with a 400, at every precision', () => {
    for (const [from, to] of [['1930', '1920'], ['1930-05', '1930-04'], ['1930-05-09', '1930-05-08'], ['1930-06-01', '1929'], ['1930', '~1920']]) {
      expect(fails(() => ties.addTie(owner, { aId: id.a, bId: id.b, kind: 'close', from, to }))).toEqual([400, KEY])
    }
  })
  it('equal, ongoing, unknown start and mixed precision are fine', () => {
    for (const [from, to] of [['1930', '1930'], ['1930-05-09', '1930-05-09'], ['1930', ''], ['', '1930'], ['1930-06-01', '1930'], ['~1930', '1930-02']]) {
      const t = ties.addTie(owner, { aId: id.a, bId: id.b, kind: 'close', from, to })
      ties.removeTie(owner, t.id)
    }
  })
  it('changing a tie to a wrong range is refused, and nothing is written', () => {
    const t = ties.addTie(owner, { aId: id.a, bId: id.b, kind: 'close', from: '1930', to: '1940' })
    expect(fails(() => ties.updateTie(owner, t.id, { to: '1925' }))).toEqual([400, KEY])
    expect(ties.updateTie(owner, t.id, { note: 'x' }).to).toBe('1940')
    ties.removeTie(owner, t.id)
  })
  it('a marker with a wrong range is refused on a card edit and by add_marker', () => {
    const bad = { id: 'm1', kind: 'patriarch', from: '1950', to: '1940' }
    expect(fails(() => people.updatePerson(owner, id.a, { markers: [bad] }))).toEqual([400, KEY])
    expect(fails(() => people.createPerson(owner, { givenName: 'Z', markers: [bad] }))).toEqual([400, KEY])
    expect(() => reg.OPS.add_marker.prepare?.(owner, { personId: id.a, marker: { kind: 'patriarch', from: '1950', to: '1940' } } as never)).toThrow(KEY)
  })
})

describe('what older versions stored', () => {
  it('a tie saved with its end before its start loads, shows, and has its note changed', () => {
    const d = db.getDb()
    d.insert(db.schema.ties).values({ id: 'old-tie', aId: id.a, bId: id.b, kind: 'conflict', direction: 'mutual', note: '', dateFrom: '1950', dateTo: '1940', createdAt: 1, updatedAt: 1 }).run()
    const t = people.getGraph(owner).ties!.find((x) => x.id === 'old-tie')!
    expect(t).toMatchObject({ from: '1950', to: '1940' })
    expect(ties.updateTie(owner, 'old-tie', { note: 'Still remembered' })).toMatchObject({ note: 'Still remembered', from: '1950', to: '1940' })
    expect(fails(() => ties.updateTie(owner, 'old-tie', { to: '1930' }))).toEqual([400, KEY])
    expect(ties.updateTie(owner, 'old-tie', { to: '1960' }).to).toBe('1960')
  })
  it('a marker saved wrong keeps loading, and other edits of the card, or of that marker, still save', () => {
    const d = db.getDb()
    const wrong = { id: 'old-m', kind: 'patriarch', from: '1950', to: '1940' }
    d.update(db.schema.persons).set({ markers: JSON.stringify([wrong]) }).where(eq(db.schema.persons.id, id.b)).run()
    expect(people.getGraph(owner).persons.find((p) => p.id === id.b)!.markers).toEqual([wrong])
    people.updatePerson(owner, id.b, { surname: 'Marchbanks-Ost' })
    people.updatePerson(owner, id.b, { markers: [{ ...wrong, note: 'Kept the farm' }] })
    expect(people.getGraph(owner).persons.find((p) => p.id === id.b)!.markers![0]).toMatchObject({ note: 'Kept the farm', from: '1950', to: '1940' })
    expect(fails(() => people.updatePerson(owner, id.b, { markers: [{ ...wrong, to: '1930' }] }))).toEqual([400, KEY])
  })
})
