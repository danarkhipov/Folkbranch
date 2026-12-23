// Audio storage and quota are server-only; story rules and history live in the shared content module.
import * as media from './media'
import { requireRole, type Actor } from './core'

export { createStory, createTextStory, deleteStory, listStories, newStory, storyAudio, updateStory, validateStorySubmission } from './story-content'

export function voiceUsage(actor: Actor) {
  requireRole(actor, 'owner')
  return { used: media.audioUsed(), limit: media.audioLimit() }
}
