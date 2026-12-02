import { beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { getDb, schema } from '../lib/db'
import { getGraph } from '../lib/ops/people'
import type { Actor } from '../lib/ops/core'
import { installBrowserDatabase } from '../lib/browser-demo/runtime-db'
import { confirmCreatePerson, denyCreatePerson, proposeCreatePerson } from '../lib/browser-demo/ai-proposals'

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
const proposalTable = '__folkbranch_browser_ai_proposals_v1'

beforeEach(() => installBrowserDatabase(getDb()))

describe('browser-local AI proposal transactions', () => {
  it('rolls the person and history back when the final proposal decision update fails', () => {
    const db = getDb()
    const id = `proposal-${randomUUID()}`
    const proposal = { type: 'create_person' as const, firstName: 'FinalUpdateFailure', lastName: 'WorkerTest' }
    const graphBefore = getGraph(actor)
    const historyBefore = db.select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()
    expect(proposeCreatePerson({ proposalId: id, proposal }).status).toBe('pending')

    const sqlite = db.$client
    const originalPrepare = sqlite.prepare.bind(sqlite)
    const prepareSpy = vi.spyOn(sqlite, 'prepare').mockImplementation(((sql: string) => {
      if (sql.includes(`UPDATE ${proposalTable} SET status = 'accepted'`)) {
        return { run: () => { throw new Error('injected final proposal decision failure') } } as never
      }
      return originalPrepare(sql) as never
    }) as typeof sqlite.prepare)
    try {
      expect(() => confirmCreatePerson(actor, { proposalId: id, proposal })).toThrow('injected final proposal decision failure')
    } finally {
      prepareSpy.mockRestore()
    }

    expect(proposeCreatePerson({ proposalId: id, proposal }).status).toBe('pending')
    expect(getGraph(actor).persons.map((person) => person.id)).toEqual(graphBefore.persons.map((person) => person.id))
    expect(db.select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()).toEqual(historyBefore)
    expect(confirmCreatePerson(actor, { proposalId: id, proposal }).status).toBe('accepted')
    expect(getGraph(actor).persons.filter((person) => person.givenName === proposal.firstName && person.surname === proposal.lastName)).toHaveLength(1)
  })

  it('rejects stored bidi controls before either confirm or deny can decide the proposal', () => {
    const db = getDb()
    const id = `proposal-${randomUUID()}`
    const proposal = { type: 'create_person' as const, firstName: 'Given', lastName: 'BidiWorkerTest' }
    const rawName = 'G\u202Eiven'
    expect(proposeCreatePerson({ proposalId: id, proposal }).status).toBe('pending')
    db.$client.prepare(`UPDATE ${proposalTable} SET first_name = ? WHERE proposal_id = ?`).run(rawName, id)

    const graphBefore = getGraph(actor)
    const historyBefore = db.select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()
    expect(() => denyCreatePerson({ proposalId: id })).toThrow(/payload is invalid/)
    expect(() => confirmCreatePerson(actor, { proposalId: id, proposal })).toThrow(/payload is invalid/)

    const stored = db.$client.prepare(`SELECT status, first_name FROM ${proposalTable} WHERE proposal_id = ?`).get(id) as { status: string; first_name: string }
    expect(stored).toEqual({ status: 'pending', first_name: rawName })
    expect(getGraph(actor).persons.map((person) => person.id)).toEqual(graphBefore.persons.map((person) => person.id))
    expect(db.select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()).toEqual(historyBefore)
  })
})
