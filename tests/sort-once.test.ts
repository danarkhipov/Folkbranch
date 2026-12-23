// Sorting must not look up the archive's language (a SQL read) or build a collator for every comparison.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listPlaces, listRepositories, savePlace } from '../lib/ops/places'
import { queryPeople } from '../lib/ops/search'
import { createPerson } from '../lib/ops/people'
import { owner } from './fixture-family'

afterEach(() => vi.restoreAllMocks())

describe('sorting by name', () => {
  it('builds one collator for a whole list of places, not one per comparison', () => {
    for (let i = 0; i < 30; i++) savePlace(owner, null, { name: `Село ${i}`, kind: 'village' })
    const spy = vi.spyOn(Intl, 'Collator')
    const list = listPlaces(owner)
    expect(list.length).toBeGreaterThanOrEqual(30)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2)
    spy.mockClear()
    listRepositories(owner)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2)
  })
  it('does the same when people are found by name', () => {
    for (let i = 0; i < 30; i++) createPerson(owner, { givenName: `Имя${i}`, surname: 'Сортов' })
    const spy = vi.spyOn(Intl, 'Collator')
    const found = queryPeople(owner, { sort: 'name', limit: 100 } as never) as { people?: unknown[] }
    expect(found).toBeTruthy()
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2)
  })
})
