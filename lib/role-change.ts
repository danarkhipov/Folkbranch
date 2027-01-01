// What changes for someone when the owner gives them another role, in words: the screen asks with them, and the assistant's
// confirmation shows them.
import type { Role } from './types'

export const roleWord = (t: (phrase: string) => string, role: Role) => (role === 'owner' ? t('owner') : role === 'editor' ? t('editor') : t('reader'))

export function roleChange(t: (phrase: string) => string, from: Role, to: Role): string {
  if (to === 'owner') return t('An owner can do everything you can: change the settings, download the whole archive, give access and take it away, yours included. To let someone only edit, choose the editor role.')
  if (to === 'reader') return t('They will no longer see living relatives or change anything. Keys that let their programs edit stop working, and what those programs left for review is rejected. The link between their account and their card is removed.')
  if (from === 'owner') return t('They will no longer change the settings or other people’s access. They will still see everyone and can change the chart and pages.')
  return t('They will see everyone, living relatives included, and can change the chart and pages.')
}
