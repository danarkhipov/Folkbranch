// A request sent twice is carried out once; a draft accepted is marked accepted with its changes or not at all.
import { describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { isBusy } from '../lib/db/trouble'
import type { Actor } from '../lib/ops/core'
import { once } from '../lib/ops/once'
import * as people from '../lib/ops/people'
import { acceptProposal, dispatch, listProposals } from '../lib/ops/proposals'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const agent: Actor = { userId: 't', name: 'Agent', role: 'editor', personId: null, tokenId: 't1', review: true }
const count = () => getDb().select().from(schema.persons).all().length
const create = (name: string) => async () => dispatch(owner, 'create_person', { person: { givenName: name, surname: 'Повторный' } })

describe('a request with a key', () => {
  it('makes one card however often it is sent, at once or later, and gives the same answer', async () => {
    const before = count()
    const [a, b] = await Promise.all([once(owner, 'persons', 'k1', create('Раз')), once(owner, 'persons', 'k1', create('Раз'))])
    const c = await once(owner, 'persons', 'k1', create('Раз'))
    expect([count() - before, (b as { id: string }).id, (c as { id: string }).id]).toEqual([1, (a as { id: string }).id, (a as { id: string }).id])
    await once(owner, 'persons', 'k2', create('Раз'))
    await once({ ...owner, userId: 'other' }, 'persons', 'k1', create('Раз'))
    expect(count() - before).toBe(3)
  })

  it('may be sent again after it failed', async () => {
    await expect(once(owner, 'persons', 'k3', async () => dispatch(owner, 'create_person', { person: { givenName: 'Два', birthDate: '31.02.1950' } }))).rejects.toThrow()
    const before = count()
    await once(owner, 'persons', 'k3', create('Два'))
    expect(count() - before).toBe(1)
  })
})

it('tells a busy database from a broken one', () => {
  expect(isBusy(Object.assign(new Error('x'), { code: 'SQLITE_BUSY_SNAPSHOT' }))).toBe(true)
  expect(isBusy(new Error('wrapped', { cause: Object.assign(new Error('x'), { code: 'SQLITE_BUSY' }) }))).toBe(true)
  expect(isBusy(Object.assign(new Error('x'), { code: 'SQLITE_FULL' }))).toBe(false)
})

describe('accepting a draft', () => {
  it('takes its changes back when it cannot be marked accepted, so accepting again makes nothing twice', async () => {
    await dispatch(agent, 'create_person', { person: { givenName: 'Черновик', surname: 'Одинокий' } })
    const [draft] = listProposals(owner)
    const sqlite = getDb().$client
    sqlite.exec("create trigger no_accept before update of status on proposals begin select raise(abort, 'disk full'); end")
    const before = count()
    expect(() => acceptProposal(owner, draft.id)).toThrow()
    expect(count()).toBe(before)
    sqlite.exec('drop trigger no_accept')
    acceptProposal(owner, draft.id)
    expect(count()).toBe(before + 1)
    expect(people.getGraph(owner).persons.filter((p) => p.givenName === 'Черновик')).toHaveLength(1)
  })
})
