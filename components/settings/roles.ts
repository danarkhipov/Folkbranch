import type { Role } from '@/lib/types'

export const ROLES: Role[] = ['editor', 'reader', 'owner']

export const INVITE_ROLES: Role[] = ['editor', 'reader']

/** What a role means, in one line. The role's own word is `roleWord` (lib/role-change.ts). */
export const roleHelp = (t: (phrase: string) => string, role: Role) => (role === 'owner' ? t('Owner: everything, including settings and other people’s access.')
  : role === 'editor' ? t('Editor: sees everyone, changes the chart and pages, and accepts or rejects what others suggest.')
  : t('Reader: views the family with living relatives hidden, and may suggest corrections.'))
