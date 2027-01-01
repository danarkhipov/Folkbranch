// Audio storage and quota are server-only; story rules and history live in the shared content module.
import { and, eq, isNull } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { announceChange } from '../live'
import * as media from './media'
import { logAccess } from './access-log'
import { requireAccess, type Actor } from './core'

export { createStory, createTextStory, deleteStory, listStories, newStory, storyAudio, updateStory, validateStorySubmission } from './story-content'

export const requestRow = (id: string) => getDb().select().from(schema.storyRequests).where(eq(schema.storyRequests.id, id)).get()

/** Closes a link that asks for a story (story-requests.ts makes them). Recordings already sent stay for review. */
export function closeRequest(actor: Actor, id: string) {
  requireAccess(actor, 'story.unask')
  getDb().transaction(() => {
    const q = schema.storyRequests
    if (getDb().update(q).set({ revokedAt: Date.now() }).where(and(eq(q.id, id), isNull(q.revokedAt))).run().changes) logAccess(actor.name, 'story_link_closed', { of: id })
  })
  announceChange('stories')
}

export function voiceUsage(actor: Actor) {
  requireAccess(actor, 'server.manage')
  return { used: media.audioUsed(), limit: media.audioLimit() }
}
