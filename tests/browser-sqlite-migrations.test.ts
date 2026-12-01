// The browser database must understand the same SQL migrations as the installed application.
// OPFS and the application operation layer are tested separately in a real browser.
import { readFileSync } from 'node:fs'
import Database from 'better-sqlite3'
import initSqlite from '@sqlite.org/sqlite-wasm'
import { describe, expect, it } from 'vitest'

describe('browser SQLite migration compatibility', () => {
  it('creates the same schema as the native SQLite engine', async () => {
    const sqlite = await initSqlite()
    const browser = new sqlite.oo1.DB(':memory:')
    const native = new Database(':memory:')
    try {
      const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as { entries: { tag: string }[] }
      expect(journal.entries.length).toBeGreaterThan(0)
      for (const { tag } of journal.entries) {
        const migration = readFileSync(`drizzle/${tag}.sql`, 'utf8')
        browser.exec(migration)
        native.exec(migration)
      }
      const sql = "select type, name, tbl_name, sql from sqlite_master where name not like 'sqlite_%' order by type, name"
      const wasmSchema = browser.exec({ sql, rowMode: 'object', returnValue: 'resultRows' })
      expect(wasmSchema.length).toBeGreaterThan(0)
      expect(wasmSchema).toEqual(native.prepare(sql).all())
    } finally {
      browser.close()
      native.close()
    }
  })
})
