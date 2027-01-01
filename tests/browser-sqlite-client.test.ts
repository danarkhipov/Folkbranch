import { readFileSync } from 'node:fs'
import initSqlite from '@sqlite.org/sqlite-wasm'
import { describe, expect, it } from 'vitest'
import { browserDatabase } from '../lib/browser-demo/database'
import { demoApi } from '../lib/browser-demo/api'
import { createSqliteClient } from '../lib/browser-demo/sqlite-client'
import * as schema from '../lib/db/schema'
import { listChronicle, putEntry } from '../lib/ops/chronicle'
import { mutateGroup, withHistoryScope, type Actor } from '../lib/ops/core'
import { listHistory } from '../lib/ops/history'

const owner: Actor = { userId: 'browser-test', name: 'Browser Test', role: 'owner', personId: null }

describe('WASM SQLite synchronous client', () => {
  it('rolls back an inner savepoint while preserving the outer transaction', async () => {
    const sqlite = await initSqlite()
    const engine = new sqlite.oo1.DB(':memory:')
    const client = createSqliteClient(engine)
    try {
      engine.exec('create table numbers (n integer)')
      client.transaction(() => {
        client.prepare('insert into numbers values (?)').run(1)
        expect(() => client.transaction(() => {
          client.prepare('insert into numbers values (?)').run(2)
          throw new Error('inner failure')
        })()).toThrow('inner failure')
        client.prepare('insert into numbers values (?)').run(3)
      })()
      expect(client.prepare('select n from numbers order by n').all()).toEqual([{ n: 1 }, { n: 3 }])
      expect(client.inTransaction).toBe(false)
    } finally {
      engine.close()
    }
  })

  it('runs the actual chronicle operation with history, undo and atomic grouped rollback', async () => {
    const sqlite = await initSqlite()
    const engine = new sqlite.oo1.DB(':memory:')
    const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as { entries: { tag: string }[] }
    for (const { tag } of journal.entries) engine.exec(readFileSync(`drizzle/${tag}.sql`, 'utf8'))
    const db = browserDatabase(engine)
    const globalDb = globalThis as unknown as { __familyDb: unknown }
    const previous = globalDb.__familyDb
    globalDb.__familyDb = db
    try {
      const person = await demoApi(owner, 'POST', 'persons', { person: { givenName: 'Unique', surname: 'Example' } }) as unknown as { id: string }
      expect(person.id).toBeTruthy()
      await demoApi(owner, 'PATCH', `persons/${person.id}`, { givenName: 'Revised', seen: { givenName: 'Unique' } })
      const graph = await demoApi(owner, 'GET', 'graph', undefined) as { persons: { id: string; givenName: string }[] }
      expect(graph.persons.find((p) => p.id === person.id)?.givenName).toBe('Revised')
      // The same hidden characters are taken out at every door of the demo, as by the server: a story is one of them.
      const story = await demoApi(owner, 'POST', 'stories', { title: 'Told\u202e here', body: 'x\u200b', about: [person.id] }) as { id: string }
      const stories = await demoApi(owner, 'GET', `persons/${person.id}/stories`, undefined) as { id: string; title: string; body: string }[]
      expect(stories.find((s) => s.id === story.id)).toMatchObject({ title: 'Told here', body: 'x' })
      const page = await demoApi(owner, 'POST', 'pages', { personId: person.id, title: 'A page' }) as { id: string; updatedAt: number }
      const saved = await demoApi(owner, 'PATCH', `pages/${page.id}`, { title: 'Edited', baseUpdatedAt: page.updatedAt }) as { updatedAt: number }
      expect(saved.updatedAt).toBeGreaterThan(page.updatedAt)
      await expect(demoApi(owner, 'PATCH', `pages/${page.id}`, { title: 'Stale', baseUpdatedAt: page.updatedAt })).rejects.toMatchObject({ status: 409 })
      const loaded = await demoApi(owner, 'GET', `pages/${page.id}`, undefined) as unknown as { title: string }
      expect(loaded.title).toBe('Edited')
      await demoApi(owner, 'DELETE', `persons/${person.id}`, undefined)
      expect(db.select().from(schema.persons).all()).toHaveLength(0)
      db.delete(schema.history).run()
      const result = await withHistoryScope(() => putEntry(owner, 'test-one', { from: '1901', title: { en: 'Test' } }))
      expect(result.historyId).toBeTruthy()
      expect(db.select().from(schema.chronicle).all()).toHaveLength(1)
      expect(listChronicle(owner).entries.map((entry) => entry.key)).toContain('test-one')
      expect(db.select().from(schema.history).all()).toHaveLength(1)
      expect(listHistory(owner).some((entry) => entry.id === result.historyId)).toBe(true)
      const undone = await demoApi(owner, 'POST', `history/${result.historyId}/undo`, {}) as { ok: boolean; undone?: string }
      expect(undone).toMatchObject({ ok: true, undone: expect.any(String) })
      expect(db.select().from(schema.chronicle).all()).toHaveLength(0)
      const histories = db.select().from(schema.history).all().length
      expect(() => mutateGroup(owner, 'failed group', () => {
        putEntry(owner, 'test-two', { from: '1902', title: { en: 'Test' } })
        throw new Error('rollback')
      })).toThrow('rollback')
      expect(db.select().from(schema.chronicle).all()).toHaveLength(0)
      expect(db.select().from(schema.history).all()).toHaveLength(histories)
      expect(db.$client.inTransaction).toBe(false)
    } finally {
      globalDb.__familyDb = previous
      engine.close()
    }
  })
})
