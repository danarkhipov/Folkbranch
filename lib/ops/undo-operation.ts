import { eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { say, tell } from './app-config'
import { may, repeatedLine, undo, type Actor } from './core'
import { withoutWidening } from './share-scope'

/** Shared by the server operation registry and the browser worker. */
export function undoOperation(actor: Actor, historyId: string) {
  const h = schema.history
  const was = getDb().select({ summary: h.summary, changes: h.changes }).from(h).where(eq(h.id, historyId)).get()
  withoutWidening(actor, () => undo(actor, historyId, say('Undone')))
  return { ok: true, ...(was?.summary ? { undone: repeatedLine(may(actor, 'story.read'), was.summary, was.changes, tell('Story')) } : {}) }
}
