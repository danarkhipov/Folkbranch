// Everyone and everything that can get into the archive, on one page for the owner: people, invitations, links for viewing, story
// links, keys for programs and the assistant. Each says what it sees and may do as the rules decide it (access-can.ts).
import { count, gt } from 'drizzle-orm'
import { currentProvider } from '../agent/provider-key'
import { UNASKED_EDITS } from '../agent/unasked'
import { getDb, schema } from '../db'
import type { Role } from '../types'
import { canOf } from './access-can'
import { type Actor, requireAccess } from './core'
import { getSetting, listInvites, ownCard } from './settings'
import { listShares } from './share'
import { listRequests } from './story-requests'
import { listTokens } from './tokens'

const as = (role: Role, more: Partial<Actor> = {}): Actor => ({ userId: '', name: '', role, personId: null, ...more })

export function accessOverview(actor: Actor) {
  requireAccess(actor, 'access.read')
  const db = getDb()
  const s = schema.session
  const devices = new Map(db.select({ id: s.userId, n: count() }).from(s).where(gt(s.expiresAt, new Date())).groupBy(s.userId).all().map((r) => [r.id, r.n]))
  const views = new Map(db.select({ id: schema.views.id, name: schema.views.name }).from(schema.views).all().map((v) => [v.id, v.name]))
  const provider = currentProvider()
  return {
    people: db.select().from(schema.user).orderBy(schema.user.createdAt).all().map((u) => {
      const role = u.role as Role
      return { id: u.id, name: u.name, role, personId: ownCard({ ...u, role }), devices: devices.get(u.id) ?? 0, can: canOf(as(role)) }
    }),
    invites: listInvites(actor).map((i) => ({ id: i.id, name: i.name, role: i.role as Role, personId: i.personId, again: !!i.userId, expiresAt: i.expiresAt.getTime(), can: canOf(as(i.role as Role)) })),
    links: listShares(actor).map((l) => ({ ...l, viewName: l.viewId ? views.get(l.viewId) ?? null : null })),
    stories: listRequests(actor).map((r) => ({ id: r.id, about: r.about, tellerName: r.tellerName, received: r.received, expiresAt: r.expiresAt, can: canOf(as('reader', { link: true })) })),
    keys: listTokens(actor).filter((k) => !k.revokedAt),
    assistant: {
      on: !!provider && getSetting('assistantEnabled') === '1', readers: getSetting('assistantForReaders') === '1', service: provider?.label ?? null, unasked: UNASKED_EDITS,
      can: canOf(as('editor', { assistant: true })), canForReader: canOf(as('reader', { assistant: true })),
    },
  }
}
export type AccessOverview = ReturnType<typeof accessOverview>
