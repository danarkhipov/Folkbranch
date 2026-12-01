import type { Database as WasmDatabase, SqlValue } from '@sqlite.org/sqlite-wasm'

// A synchronous, deliberately small better-sqlite3-compatible surface for the
// Drizzle session. The connection belongs to one worker and is never shared.
export function createSqliteClient(db: WasmDatabase) {
  let depth = 0
  let sequence = 0

  function prepare(sql: string, arrayRows = false, scalar = false) {
    function rows(params: unknown[], first: boolean): unknown[] {
      const stmt = db.prepare(sql)
      try {
        if (params.length) stmt.bind(params as SqlValue[])
        const result: unknown[] = []
        while (stmt.step()) {
          const row = arrayRows || scalar ? stmt.get([]) : stmt.get({})
          result.push(scalar ? (row as SqlValue[])[0] : row)
          if (first) break
        }
        return result
      } finally {
        stmt.finalize()
      }
    }
    return {
      raw: () => prepare(sql, true, false),
      pluck: () => prepare(sql, true, true),
      get: (...params: unknown[]) => rows(params, true)[0],
      all: (...params: unknown[]) => rows(params, false),
      *iterate(...params: unknown[]) {
        const stmt = db.prepare(sql)
        try {
          if (params.length) stmt.bind(params as SqlValue[])
          while (stmt.step()) {
            const row = arrayRows || scalar ? stmt.get([]) : stmt.get({})
            yield scalar ? (row as SqlValue[])[0] : row
          }
        } finally {
          stmt.finalize()
        }
      },
      run: (...params: unknown[]) => {
        const stmt = db.prepare(sql)
        try {
          if (params.length) stmt.bind(params as SqlValue[])
          while (stmt.step()) { /* consume RETURNING rows */ }
          return { changes: db.changes(), lastInsertRowid: db.selectValue('select last_insert_rowid()') }
        } finally {
          stmt.finalize()
        }
      },
    }
  }

  function transaction<T>(fn: (...args: never[]) => T) {
    const execute = (...args: never[]): T => {
      const nested = depth > 0
      const savepoint = `folkbranch_${++sequence}`
      db.exec(nested ? `savepoint ${savepoint}` : 'begin')
      depth++
      try {
        const result = fn(...args)
        if (result && typeof (result as { then?: unknown }).then === 'function') throw new TypeError('SQLite transactions must be synchronous')
        db.exec(nested ? `release savepoint ${savepoint}` : 'commit')
        return result
      } catch (error) {
        if (nested) {
          db.exec(`rollback to savepoint ${savepoint}`)
          db.exec(`release savepoint ${savepoint}`)
        } else db.exec('rollback')
        throw error
      } finally {
        depth--
      }
    }
    return Object.assign(execute, { deferred: execute })
  }

  return {
    prepare,
    transaction,
    get inTransaction() { return depth > 0 },
    pragma: (name: string, options?: { simple?: boolean }) => {
      const rows = prepare(`pragma ${name}`, !!options?.simple, !!options?.simple).all()
      return options?.simple ? rows[0] : rows
    },
  }
}
