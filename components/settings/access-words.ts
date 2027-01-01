import { may } from '@/lib/access/policy'
import type { Can } from '@/lib/ops/access-can'
import type { AccessLine } from '@/lib/ops/access-log'
import { translate } from '@/lib/i18n'
import type { Lang } from '@/lib/types'

/** What somebody sees, from the server's own answer (lib/ops/access-can.ts). `card`: a reader's own card, which they see whole. */
export function seesWords(lang: Lang, can: Can, card?: string | null) {
  if (!can.reads) return translate(lang, 'Only records a story. Sees nothing of the archive but this name.')
  if (can.living) return translate(lang, 'Sees everyone, living relatives included')
  return card ? translate(lang, 'Living relatives are hidden, except their own card: {name}', { name: card }) : translate(lang, 'Living relatives are hidden')
}

/** What a program with a key may do by itself, and what waits for a person. */
export function keyWords(lang: Lang, can: Can) {
  if (can.edit === 'deny') return translate(lang, 'Read only')
  if (can.edit === 'review') return translate(lang, 'Changes need review')
  return can.erase === 'allow' ? translate(lang, 'Changes and deletions apply at once') : translate(lang, 'Changes apply at once, deletions wait for review')
}

/** Whether the assistant answers readers too, or only those who may edit. */
export const answersReaders = (on: boolean) => on && may({ role: 'reader', assistant: true }, 'assistant.use')

/** One line of the log. */
export function actWords(lang: Lang, l: AccessLine, role: (r: NonNullable<AccessLine['role']>) => string): string {
  const to = l.to || translate(lang, 'No name')
  switch (l.what) {
    case 'invited': return `${translate(lang, 'Invitation: {name}', { name: to })}${l.role ? ` (${role(l.role)})` : ''}`
    case 'sign_in_link': return translate(lang, 'New sign-in link: {name}', { name: to })
    case 'invite_cancelled': return translate(lang, 'Invitation cancelled: {name}', { name: to })
    case 'role': return `${translate(lang, 'Role changed: {name}', { name: to })}, ${l.from ? role(l.from) : ''} → ${l.role ? role(l.role) : ''}`
    case 'removed': return translate(lang, 'Access removed: {name}', { name: to })
    case 'signed_out': return translate(lang, 'Signed out on all devices: {name}', { name: to })
    case 'card_linked': return translate(lang, 'Account linked to its card: {name}', { name: to })
    case 'card_unlinked': return translate(lang, 'Account unlinked from its card: {name}', { name: to })
    case 'key_made': return translate(lang, 'Key made: {name}', { name: to })
    case 'key_trusted': return translate(lang, 'Key trusted with deletions: {name}', { name: to })
    case 'key_untrusted': return translate(lang, 'Key no longer trusted with deletions: {name}', { name: to })
    case 'key_revoked': return translate(lang, 'Key revoked: {name}', { name: to })
    case 'link_made': return translate(lang, 'Link for viewing made: {name}', { name: to })
    case 'link_closed': return translate(lang, 'Link for viewing closed: {name}', { name: to })
    case 'story_link_made': return translate(lang, 'Story link made')
    case 'story_link_closed': return translate(lang, 'Story link closed')
    case 'assistant_on': return translate(lang, 'Assistant turned on')
    case 'assistant_off': return translate(lang, 'Assistant turned off')
    case 'readers_on': return translate(lang, 'Assistant opened to readers')
    case 'readers_off': return translate(lang, 'Assistant closed to readers')
  }
}
