import { describe, expect, it, vi } from 'vitest'
import type { Database } from '@sqlite.org/sqlite-wasm'
import { migrateBrowserDatabase } from '../lib/browser-demo/migrate'

const migrations = [{ hash: 'first', folderMillis: 100, sql: ['SELECT 1'], bps: true }]

describe('browser migration journal', () => {
  it.each([
    [[['unknown', 100]]],
    [[['first', 999]]],
    [[['first', null]]],
    [[['first', 100], ['first', 100]]],
  ])('refuses an incompatible or damaged journal before starting migrations: %j', (rows) => {
    const exec = vi.fn((arg: unknown) => typeof arg === 'object' ? rows : undefined)
    const db = { exec, selectValue: vi.fn() } as unknown as Database
    expect(() => migrateBrowserDatabase(db, migrations)).toThrow('newer or incompatible version')
    expect(db.selectValue).not.toHaveBeenCalled()
    expect(exec).not.toHaveBeenCalledWith('BEGIN')
  })

  it('accepts a matching journal without replaying the migration', () => {
    const exec = vi.fn((arg: unknown) => typeof arg === 'object' ? [['first', 100]] : undefined)
    const db = { exec, selectValue: () => 100 } as unknown as Database
    migrateBrowserDatabase(db, migrations)
    expect(exec).toHaveBeenCalledWith('COMMIT')
    expect(exec).not.toHaveBeenCalledWith('SELECT 1')
  })
})
