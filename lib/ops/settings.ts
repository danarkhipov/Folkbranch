import { createHash, randomBytes } from 'node:crypto'
import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { revokeLiveAccess } from '../live'
import { getDb, schema } from '../db'
import { setDateStyle, setOpenEnd, type Role } from '../types'
import { Actor, newId, OpError, requireRole } from './core'
import { dateStyleNow, say, tell } from './app-config'
export { listHistory } from './history'
import { refuseInDemo } from '../demo-mode'

export { archiveDateFormat, archiveLang, assistantShownFor, dateStyleNow, effectiveDateFormat, getSetting, localDates, personalDateFormat, say, sayDate, sayRange, setAssistantShownFor, setPersonalDateFormat, setSetting, tell, withDateFormat, withViewerDates } from './app-config'

export const hasUsers = () => !!getDb().select({ id: schema.user.id }).from(schema.user).limit(1).get()

const hash = (t: string) => createHash('sha256').update(t).digest('hex')
const INVITE_TTL = 30 * 24 * 3600 * 1000

const isAlive = (personId: string) => {
  const p = getDb().select({ living: schema.persons.living, deathDate: schema.persons.deathDate }).from(schema.persons).where(eq(schema.persons.id, personId)).get()
  return !!p && p.living && !p.deathDate
}

function assertAlive(personId: string | null | undefined) {
  if (personId && !isAlive(personId)) throw new OpError(400, tell('Only a living person can be chosen'))
}

/** A card stops being someone's when its person turns out to have died; an undo brings the link back. */
export const ownCard = (personId: string | null | undefined) => (personId && isAlive(personId) ? personId : null)

export function createInvite(actor: Actor, input: { name: string; role: Role; personId?: string | null; userId?: string | null }) {
  refuseInDemo()
  requireRole(actor, 'owner')
  assertAlive(input.personId)
  const token = randomBytes(24).toString('base64url')
  const now = Date.now()
  getDb().insert(schema.invites).values({
    id: newId(),
    tokenHash: hash(token),
    name: input.name,
    role: input.role,
    personId: input.personId ?? null,
    userId: input.userId ?? null,
    createdBy: actor.userId,
    createdAt: new Date(now),
    expiresAt: new Date(now + INVITE_TTL),
  }).run()
  return { token }
}

export function findInvite(token: string) {
  const row = getDb().select().from(schema.invites).where(eq(schema.invites.tokenHash, hash(token))).get()
  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) return null
  return row
}

/** RECOVERY_TOKEN in the environment gets the owner back in after losing the session cookie. */
export function isRecoveryToken(token: string) {
  const expected = process.env.RECOVERY_TOKEN
  return !!expected && hash(token) === hash(expected)
}

export function findOwnerId() {
  return getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.role, 'owner')).limit(1).get()?.id ?? null
}

export function listInvites(actor: Actor) {
  requireRole(actor, 'owner')
  return getDb().select({
    id: schema.invites.id, name: schema.invites.name, role: schema.invites.role, expiresAt: schema.invites.expiresAt,
  // An owner's own sign-in link from the command line is not someone invited.
  }).from(schema.invites).where(and(isNull(schema.invites.usedAt), ne(schema.invites.createdBy, 'cli'))).orderBy(desc(schema.invites.createdAt)).all()
    .filter((i) => i.expiresAt.getTime() > Date.now())
}

export function revokeInvite(actor: Actor, id: string) {
  requireRole(actor, 'owner')
  getDb().delete(schema.invites).where(eq(schema.invites.id, id)).run()
}

export function listUsers(actor: Actor) {
  requireRole(actor, 'owner')
  return getDb().select({ id: schema.user.id, name: schema.user.name, role: schema.user.role, personId: schema.user.personId }).from(schema.user).all()
}

export function setUserRole(actor: Actor, id: string, role: Role) {
  requireRole(actor, 'owner')
  if (id === actor.userId) throw new OpError(400, 'cannot change your own role')
  const db = getDb()
  db.transaction(() => {
    if (role !== 'owner') keepAnOwner(id)
    db.update(schema.user).set({ role }).where(eq(schema.user.id, id)).run()
    // A reader's agent cannot keep writing: the person's editing tokens go with the right to edit.
    if (role === 'reader') db.update(schema.apiTokens).set({ revokedAt: Date.now() }).where(and(eq(schema.apiTokens.createdBy, id), eq(schema.apiTokens.role, 'editor'), isNull(schema.apiTokens.revokedAt))).run()
  })
  if (role === 'reader') revokeLiveAccess(id)
}

/** Two owners removing each other at once would leave nobody to run the archive: the last owner stays. */
function keepAnOwner(id: string) {
  const owners = getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.role, 'owner')).all()
  if (owners.length <= 1 && owners.some((o) => o.id === id)) throw new OpError(409, tell('The archive must keep at least one owner'))
}

export function removeUser(actor: Actor, id: string) {
  requireRole(actor, 'owner')
  if (id === actor.userId) throw new OpError(400, 'cannot remove yourself')
  const db = getDb()
  // Closing access also ends the keys this person handed out and the links that would sign them back in.
  db.transaction(() => {
    keepAnOwner(id)
    db.update(schema.apiTokens).set({ revokedAt: Date.now() }).where(eq(schema.apiTokens.createdBy, id)).run()
    db.delete(schema.invites).where(eq(schema.invites.userId, id)).run()
    db.delete(schema.user).where(eq(schema.user.id, id)).run()
  })
  revokeLiveAccess(id)
}

export function setMyPerson(actor: Actor, personId: string | null) {
  // A reader's card decides which living person they may see, so only the owner links it.
  if (personId && actor.role === 'reader') throw new OpError(403, 'ask the owner to link your card')
  assertAlive(personId)
  getDb().update(schema.user).set({ personId }).where(eq(schema.user.id, actor.userId)).run()
}

// What the server writes for a living person's open range follows the archive's language.
setOpenEnd(() => say('now'))
// And in the viewer's own format and language, for the person being answered.
setDateStyle(() => dateStyleNow())
