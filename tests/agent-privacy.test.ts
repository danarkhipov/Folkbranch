// An agent never decides who is shown as living or private, whichever operation it comes through (docs/FOR_AGENTS.md).
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import { getGraph, getPersonRow } from '../lib/ops/people'
import { acceptProposal, dispatch } from '../lib/ops/proposals'
import { assistantActor } from '../lib/agent/agent'
import { loadFamily, owner, reader } from './fixture-family'

let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })

const token: Actor = { userId: 'u-agent', name: 'Агент', role: 'editor', personId: null, tokenId: 'tok-privacy' }
const assistant = assistantActor({ userId: 'u-editor', name: 'Егор', role: 'editor', personId: null })
const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ status: 403 })
const stillLiving = () => { const r = getPersonRow(f.living.id); expect(r.living).toBe(true); expect(r.deathDate ?? '').toBe(''); expect(r.deathPlace ?? '').toBe('') }

describe.each([['an API token', token], ['the assistant', assistant]])('%s and a living person', (_n, who) => {
  it('cannot record a death through add_version', async () => {
    await refused(dispatch(who, 'add_version', { personId: f.living.id, field: 'deathDate', value: '2020', source: { title: 'Слух' } }))
    await refused(dispatch(who, 'add_version', { personId: f.living.id, field: 'deathPlace', value: 'Тула', source: { title: 'Слух' } }))
    stillLiving()
  })
  it('cannot flip living or set a death date through update_person', async () => {
    await refused(dispatch(who, 'update_person', { id: f.living.id, patch: { living: false } }))
    await refused(dispatch(who, 'update_person', { id: f.living.id, patch: { deathDate: '2020' } }))
    stillLiving()
  })
  it('cannot do it through update_people either', async () => {
    await expect(dispatch(who, 'update_people', { changes: [{ id: f.living.id, patch: { living: false } }] })).rejects.toBeTruthy()
    stillLiving()
  })
  it('can still change other things', async () => {
    await dispatch(who, 'update_person', { id: f.living.id, patch: { birthPlace: 'Тайноград' } })
  })
  it('cannot create a new card shown as not living, which readers would see', async () => {
    await refused(dispatch(who, 'create_person', { person: { givenName: 'Ласточка', surname: 'Новичкова', birthDate: '1995', living: false } }))
    expect(getGraph(reader).persons.filter((p) => p.surname === 'Новичкова' || p.givenName === 'Ласточка')).toHaveLength(0)
    // A card that is not living by its own data is still the agent's to write.
    await dispatch(who, 'create_person', { person: { givenName: 'Прадед', surname: `Давний-${_n.length}`, birthDate: '1850', living: false } })
    expect(getGraph(owner).persons.some((p) => p.surname === `Давний-${_n.length}` && !p.living)).toBe(true)
  })
  it('cannot make a dead person living (hide them) either', async () => {
    await refused(dispatch(who, 'update_person', { id: f.pyotr.id, patch: { living: true } }))
    expect(getPersonRow(f.pyotr.id).living).toBe(false)
  })
})

describe('a person', () => {
  it('can mark someone as dead', async () => {
    const { updatePerson } = await import('../lib/ops/people')
    updatePerson(owner, f.living.id, { deathDate: '2024' })
    expect(getPersonRow(f.living.id).living).toBe(false)
    updatePerson(owner, f.living.id, { living: true, deathDate: '', deathPlace: '' })
    expect(getPersonRow(f.living.id).living).toBe(true)
  })
})

describe('a GEDCOM merge by an agent', () => {
  it('cannot fill a living person’s death date', async () => {
    const ged = `0 HEAD\n1 GEDC\n2 VERS 5.5.1\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Анна /Живинская/\n1 SEX F\n1 BIRT\n2 DATE 1990\n2 PLAC Тайноград\n1 DEAT\n2 DATE 2020\n0 TRLR\n`
    const queued = await dispatch(token, 'import_gedcom', { text: ged, mode: 'merge' }) as { proposalId?: string; id?: string }
    const id = queued.proposalId ?? queued.id!
    await expect(Promise.resolve().then(() => acceptProposal(owner, id))).rejects.toBeTruthy()
    stillLiving()
  })
})
