import type Database from 'better-sqlite3'
import type { Database as WasmDatabase } from '@sqlite.org/sqlite-wasm'
import { BetterSQLiteSession } from 'drizzle-orm/better-sqlite3/session'
import { createTableRelationsHelpers, extractTablesRelationalConfig } from 'drizzle-orm/relations'
import { BaseSQLiteDatabase, SQLiteSyncDialect } from 'drizzle-orm/sqlite-core'
import type { DB } from '../db'
import * as schema from '../db/schema'
import { createSqliteClient } from './sqlite-client'

// The session itself has no native dependency; the ordinary Drizzle driver
// imports better-sqlite3 at runtime and therefore cannot enter a browser bundle.
export function browserDatabase(engine: WasmDatabase): DB {
  const client = createSqliteClient(engine)
  const tables = extractTablesRelationalConfig(schema, createTableRelationsHelpers)
  const relations = { fullSchema: schema, schema: tables.tables, tableNamesMap: tables.tableNamesMap }
  const dialect = new SQLiteSyncDialect()
  const session = new BetterSQLiteSession(client as unknown as Database.Database, dialect, relations)
  const db = new BaseSQLiteDatabase('sync', dialect, session, relations)
  return Object.assign(db, { $client: client }) as unknown as DB
}
