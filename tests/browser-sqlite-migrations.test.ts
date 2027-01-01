// The browser database must understand the same SQL migrations as the installed application.
// OPFS and the application operation layer are tested separately in a real browser.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import Database from 'better-sqlite3'
import initSqlite from '@sqlite.org/sqlite-wasm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { describe, expect, it } from 'vitest'
import { migrateBrowserDatabase } from '../lib/browser-demo/migrate'

describe('browser SQLite migration compatibility', () => {
  it('generates the browser migration bundle from the server migration files', () => {
    // Never replace the running demo's worker or invalidate a production build.
    const dir = mkdtempSync(join(tmpdir(), 'fb-migrations-'))
    try {
      execFileSync(process.execPath, ['scripts/browser-demo-assets.mjs', dir])
      const bundled = JSON.parse(readFileSync(join(dir, 'migrations.json'), 'utf8'))
      expect(bundled).toEqual(readMigrationFiles({ migrationsFolder: 'drizzle' }))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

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

  it('matches the native migration journal and safely reruns after an upgrade', async () => {
    const sqlite = await initSqlite()
    const browser = new sqlite.oo1.DB(':memory:')
    const native = new Database(':memory:')
    try {
      const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' })
      const split = migrations.length - 1
      expect(split).toBeGreaterThan(0)
      migrateBrowserDatabase(browser, migrations.slice(0, split))
      migrateBrowserDatabase(browser, migrations)
      migrateBrowserDatabase(browser, migrations)
      migrate(drizzle(native), { migrationsFolder: 'drizzle' })
      const sql = 'select hash, created_at from __drizzle_migrations order by rowid'
      expect(browser.exec({ sql, rowMode: 'object', returnValue: 'resultRows' })).toEqual(native.prepare(sql).all())
      const schemaSql = "select type, name, tbl_name, sql from sqlite_master where name not like 'sqlite_%' and name != '__drizzle_migrations' order by type, name"
      expect(browser.exec({ sql: schemaSql, rowMode: 'object', returnValue: 'resultRows' })).toEqual(native.prepare(schemaSql).all())
      expect(browser.exec({ sql: 'pragma table_info(__drizzle_migrations)', rowMode: 'object', returnValue: 'resultRows' })).toEqual(native.prepare('pragma table_info(__drizzle_migrations)').all())
    } finally {
      browser.close()
      native.close()
    }
  })

  it('rolls back all pending schema changes when a migration fails', async () => {
    const sqlite = await initSqlite()
    const browser = new sqlite.oo1.DB(':memory:')
    try {
      const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' })
      const failing = { ...migrations[1], sql: ['CREATE TABLE browser_test (id INTEGER)', 'INVALID SQL'] }
      migrateBrowserDatabase(browser, migrations.slice(0, 1))
      expect(() => migrateBrowserDatabase(browser, [migrations[0], failing])).toThrow()
      expect(browser.selectValue("select count(*) from sqlite_master where name='browser_test'")).toBe(0)
      expect(browser.selectValue('select count(*) from __drizzle_migrations')).toBe(1)
    } finally {
      browser.close()
    }
  })

  it('refuses an older build without changing the newer archive', async () => {
    const sqlite = await initSqlite()
    const browser = new sqlite.oo1.DB(':memory:')
    try {
      const migrations = readMigrationFiles({ migrationsFolder: 'drizzle' })
      migrateBrowserDatabase(browser, migrations)
      const count = browser.selectValue('select count(*) from __drizzle_migrations')
      expect(() => migrateBrowserDatabase(browser, migrations.slice(0, -1))).toThrow('newer or incompatible')
      expect(browser.selectValue('select count(*) from __drizzle_migrations')).toBe(count)
      expect(browser.selectValue("select count(*) from sqlite_master where name='chronicle'")).toBe(1)
    } finally {
      browser.close()
    }
  })
})
