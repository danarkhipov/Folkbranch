import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { say } from './app-config'
import { undo, type Actor } from './core'

/** Shared by the server operation registry and the browser worker. */
export function undoOperation(actor: Actor, historyId: string) {
  const was = getDb().select({ summary: schema.history.summary }).from(schema.history).where(eq(schema.history.id, historyId)).get()?.summary
  undo(actor, historyId, say('Undone'))
  return { ok: true, ...(was ? { undone: was } : {}) }
}
