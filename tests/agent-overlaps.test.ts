// find_overlaps and get_statistics walk the archive once, not once a person or a pair. What they answer is what the plain
// pair-by-pair way answers, which is written out here to compare with.
import { beforeAll, describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import type { Actor } from '../lib/ops/core'
import { getGraph } from '../lib/ops/people'
import { RELATIVES } from '../lib/ops/agent-tools/relatives'
import { unionEnd, type Person } from '../lib/types'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }

/** The same invented family every run: births far apart and close together, a death before the birth, years not known. */
beforeAll(() => {
  let seed = 7
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n
  const db = getDb()
  const towns = ['Onetown', 'Twotown, North', 'Threetown', '']
  db.transaction(() => {
    for (let i = 0; i < 90; i++) {
      const born = next(9) ? 1800 + next(200) : null
      const died = born && next(4) ? born + next(100) - (next(20) ? 0 : 120) : null
      db.insert(schema.persons).values({ id: `p${i}`, givenName: `N${i}`, surname: 'Family', sex: next(2) ? 'M' : 'F', birthYear: born, deathYear: died, living: !died && !!born && born > 1940 && !next(3), birthPlace: towns[next(4)], deathPlace: towns[next(4)], keepPrivate: !next(15) } as never).run()
      if (i > 20 && next(3)) db.insert(schema.parentChild).values({ id: `l${i}`, parentId: `p${next(i)}`, childId: `p${i}`, kind: 'birth' } as never).run()
    }
    for (let i = 0; i < 60; i++) db.insert(schema.unions).values({ id: `u${i}`, aId: `p${next(45)}`, bId: `p${45 + next(45)}`, kind: 'marriage', endKind: next(3) ? '' : 'divorced' } as never).onConflictDoNothing().run()
  })
})

const span = (p: Person): [number, number] | null => (p.birthYear ? [p.birthYear, p.deathYear ?? (p.living ? new Date().getFullYear() : p.birthYear + 80)] : null)
const placesOf = (p: Person) => [...new Set([p.birthPlace, p.deathPlace, ...p.facts.map((f) => f.place)].map((s) => s.split(',')[0].trim()).filter(Boolean))]

function overlapsByPairs(a: Actor, limit: number) {
  const byPlace = new Map<string, Person[]>()
  for (const p of getGraph(a).persons.filter((q) => !q.hidden)) for (const place of placesOf(p)) byPlace.set(place, [...(byPlace.get(place) ?? []), p])
  return [...byPlace].filter(([, list]) => list.length > 1).map(([place, list]) => {
    const pairs: { a: string; b: string; from: number; to: number }[] = []
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const s = span(list[i]), t = span(list[j])
      if (s && t && Math.max(s[0], t[0]) <= Math.min(s[1], t[1])) pairs.push({ a: list[i].id, b: list[j].id, from: Math.max(s[0], t[0]), to: Math.min(s[1], t[1]) })
    }
    return { place, ids: list.map((p) => p.id), overlapping: pairs.length, pairs: pairs.slice(0, 30) }
  }).filter((r) => r.overlapping > 0).sort((m, n) => n.overlapping - m.overlapping).slice(0, limit)
}

function marriagesByScanning(a: Actor, inGroup: Person[]) {
  const g = getGraph(a)
  const seen = new Set(g.persons.filter((p) => !p.hidden).map((p) => p.id))
  const ids = new Set(inGroup.flatMap((p) => g.unions.filter((u) => (u.aId === p.id || u.bId === p.id) && seen.has(u.aId) && seen.has(u.bId)).map((u) => u.id)))
  return { marriages: ids.size, divorced: [...ids].filter((id) => unionEnd(g.unions.find((u) => u.id === id)!) === 'divorced').length }
}

describe('counts over the whole archive', () => {
  it('finds the same overlaps, in the same order, as comparing every pair', () => {
    for (const a of [owner, reader]) {
      const got = RELATIVES.find_overlaps.run(a, { limit: 20 }) as { place: string; people: { id: string }[]; overlapping: number; pairs: unknown[] }[]
      const want = overlapsByPairs(a, 20)
      expect(want.length).toBeGreaterThan(1)
      expect(want[0].overlapping).toBeGreaterThan(30)
      expect(got.map(({ place, people, overlapping, pairs }) => ({ place, ids: people.map((p) => p.id), overlapping, pairs }))).toEqual(want)
      expect(RELATIVES.find_overlaps.run(a, { place: 'two', limit: 1 })).toMatchObject([{ place: 'Twotown' }])
    }
  })

  it('counts the same marriages in every group', () => {
    for (const a of [owner, reader]) {
      const people = getGraph(a).persons.filter((p) => !p.hidden)
      const got = RELATIVES.get_statistics.run(a, { by: 'sex', limit: 40 }) as { people: number; groups: { group: string; people: number; marriages: number; divorced: number }[] }
      expect(got.people).toBe(people.length)
      for (const group of got.groups) {
        const list = people.filter((p) => (p.sex || 'unknown') === group.group)
        expect({ ...marriagesByScanning(a, list), people: list.length }).toEqual({ marriages: group.marriages, divorced: group.divorced, people: group.people })
      }
      expect(got.groups.some((g) => g.divorced > 0)).toBe(true)
    }
  })
})
