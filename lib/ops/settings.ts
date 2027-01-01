import { randomBytes } from 'node:crypto'
import { isLiving } from '../life'
import { and, desc, eq, isNotNull, isNull, ne, type SQL } from 'drizzle-orm'
import { revokeLiveAccess, announceChange } from '../live'
import { getDb, schema } from '../db'
import { setDateStyle, setOpenEnd, type Role } from '../types'
import { may } from '../access/policy'
import { type Actor, newId, OpError, requireAccess } from './core'
import { dateStyleNow, say, tell } from './app-config'
import { cutOff } from './tokens'
import { tokenHash as hash } from '../../scripts/grant-token.mjs'
import { sameSecret } from '../same-secret'
import { logAccess } from './access-log'
export { listHistory } from './history'
import { refuseInDemo } from '../demo-mode'

export { archiveDateFormat, archiveLang, assistantShownFor, dateStyleNow, effectiveDateFormat, getSetting, localDates, personalDateFormat, say, sayDate, sayRange, setAssistantShownFor, setPersonalDateFormat, setSetting, tell, withDateFormat, withViewerDates } from './app-config'

export const hasUsers = () => !!getDb().select({ id: schema.user.id }).from(schema.user).limit(1).get()

const INVITE_TTL = 30 * 24 * 3600 * 1000

const isAlive = (personId: string) => {
  const p = getDb().select({ living: schema.persons.living, deathDate: schema.persons.deathDate }).from(schema.persons).where(eq(schema.persons.id, personId)).get()
  return !!p && isLiving(p)
}

function assertAlive(personId: string | null | undefined) {
  if (personId && !isAlive(personId)) throw new OpError(400, tell('Only a living person can be chosen'))
}

type Account = { id?: string; role: Role; personId?: string | null; createdAt: Date }
/**
 * A reader's own card shows them one living person whole, so it is theirs only if the owner gave it: with the invitation
 * this account was made by, or later on the page of access (setUserPerson leaves a used invitation of this account's own). Before 1.13 an editor who had chosen a card kept it on becoming a reader; that link counts for nothing now.
 */
const givenToReader = (u: Account) => getDb().select({ at: schema.invites.usedAt, userId: schema.invites.userId }).from(schema.invites)
  .where(and(eq(schema.invites.personId, u.personId!), eq(schema.invites.role, 'reader'), isNotNull(schema.invites.usedAt))).all()
  .some(({ at, userId }) => (userId ? userId === u.id : Math.abs(at!.getTime() - new Date(u.createdAt).getTime()) < 60_000))

/** A card stops being someone's when its person turns out to have died; an undo brings the link back. */
export const ownCard = (u: Account) => (u.personId && isAlive(u.personId) && (may(u, 'card.claim') || givenToReader(u)) ? u.personId : null)

export function createInvite(actor: Actor, input: { name: string; role: Role; personId?: string | null; userId?: string | null }) {
  refuseInDemo()
  requireAccess(actor, 'access.grant')
  // Nobody new comes in as an owner: that is a step of its own, on someone already here. A link that signs an owner back in is for their own account.
  if (input.role === 'owner' && !(input.userId && getDb().select({ id: schema.user.id }).from(schema.user).where(and(eq(schema.user.id, input.userId), eq(schema.user.role, 'owner'))).get())) throw new OpError(400, 'an invitation cannot make a new owner: invite them, then make them an owner')
  assertAlive(input.personId)
  const token = randomBytes(24).toString('base64url')
  const now = Date.now()
  const id = newId()
  getDb().transaction(() => {
    logAccess(actor.name, input.userId ? 'sign_in_link' : 'invited', { of: id, to: input.name, role: input.role })
    getDb().insert(schema.invites).values({
      id,
      tokenHash: hash(token),
      name: input.name,
      role: input.role,
      personId: input.personId ?? null,
      userId: input.userId ?? null,
      createdBy: actor.userId,
      createdAt: new Date(now),
      expiresAt: new Date(now + INVITE_TTL),
    }).run()
  })
  announceChange('access')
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
  return !!expected && sameSecret(token, expected)
}

export function findOwnerId() {
  return getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.role, 'owner')).limit(1).get()?.id ?? null
}

export function listInvites(actor: Actor) {
  requireAccess(actor, 'access.read')
  return getDb().select({
    id: schema.invites.id, name: schema.invites.name, role: schema.invites.role, personId: schema.invites.personId, userId: schema.invites.userId, expiresAt: schema.invites.expiresAt,
  // An owner's own sign-in link from the command line is not someone invited.
  }).from(schema.invites).where(and(isNull(schema.invites.usedAt), ne(schema.invites.createdBy, 'cli'))).orderBy(desc(schema.invites.createdAt)).all()
    .filter((i) => i.expiresAt.getTime() > Date.now())
}

export function revokeInvite(actor: Actor, id: string) {
  requireAccess(actor, 'access.grant')
  getDb().transaction(() => {
    const was = getDb().select({ name: schema.invites.name, role: schema.invites.role }).from(schema.invites).where(eq(schema.invites.id, id)).get()
    if (!was) return
    logAccess(actor.name, 'invite_cancelled', { of: id, to: was.name, role: was.role as Role })
    getDb().delete(schema.invites).where(eq(schema.invites.id, id)).run()
  })
  announceChange('access')
}

export function listUsers(actor: Actor) {
  requireAccess(actor, 'access.read')
  return getDb().select({ id: schema.user.id, name: schema.user.name, role: schema.user.role, personId: schema.user.personId }).from(schema.user).all()
}

export function setUserRole(actor: Actor, id: string, role: Role) {
  requireAccess(actor, 'access.grant')
  if (id === actor.userId) throw new OpError(400, 'cannot change your own role')
  const db = getDb()
  db.transaction(() => {
    if (role !== 'owner') keepAnOwner(id)
    const account = db.select({ name: schema.user.name, role: schema.user.role }).from(schema.user).where(eq(schema.user.id, id)).get()
    const was = account?.role
    // An editor may point their account at any living card, and a reader sees that one card whole: the link goes with the right
    // to edit, or it would show them a living relative nobody chose to show. The owner gives a reader's card with an invitation.
    const unlink = role === 'reader' && was !== 'reader' ? { personId: null } : {}
    db.update(schema.user).set({ role, ...unlink }).where(eq(schema.user.id, id)).run()
    if (account && was !== role) logAccess(actor.name, 'role', { to: account.name, from: was as Role, role })
    // A reader's agent cannot keep writing: the person's editing tokens go with the right to edit.
    if (role === 'reader') cutOff(tokensOf(id, eq(schema.apiTokens.role, 'editor')), actor.name)
  })
  if (role === 'reader') revokeLiveAccess(id)
  announceChange('access')
}

const tokensOf = (userId: string, only?: SQL) => getDb().select({ id: schema.apiTokens.id }).from(schema.apiTokens).where(and(eq(schema.apiTokens.createdBy, userId), isNull(schema.apiTokens.revokedAt), only)).all().map((r) => r.id)

/** Two owners removing each other at once would leave nobody to run the archive: the last owner stays. */
function keepAnOwner(id: string) {
  const owners = getDb().select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.role, 'owner')).all()
  if (owners.length <= 1 && owners.some((o) => o.id === id)) throw new OpError(409, tell('The archive must keep at least one owner'))
}

export function removeUser(actor: Actor, id: string) {
  requireAccess(actor, 'access.remove')
  if (id === actor.userId) throw new OpError(400, 'cannot remove yourself')
  const db = getDb()
  // Closing access also ends the keys this person handed out and the links that would sign them back in.
  db.transaction(() => {
    keepAnOwner(id)
    const account = db.select({ name: schema.user.name, role: schema.user.role }).from(schema.user).where(eq(schema.user.id, id)).get()
    if (account) logAccess(actor.name, 'removed', { to: account.name, role: account.role as Role })
    cutOff(tokensOf(id), actor.name)
    db.delete(schema.invites).where(eq(schema.invites.userId, id)).run()
    db.delete(schema.user).where(eq(schema.user.id, id)).run()
  })
  revokeLiveAccess(id)
  announceChange('access')
}

/** Ends every sign-in of someone else, for a lost phone. Their access stays: they come back by a new link or a linked way of signing in. */
export function signOutUser(actor: Actor, id: string) {
  requireAccess(actor, 'access.signout')
  if (id === actor.userId) throw new OpError(400, 'your own devices are signed out under My account')
  const db = getDb()
  db.transaction(() => {
    const account = db.select({ name: schema.user.name }).from(schema.user).where(eq(schema.user.id, id)).get()
    if (!account) throw new OpError(404, 'not found')
    if (db.delete(schema.session).where(eq(schema.session.userId, id)).run().changes) logAccess(actor.name, 'signed_out', { to: account.name })
  })
  revokeLiveAccess(id)
  announceChange('access')
}

/** The owner says which card is someone's own, or takes that back. A reader then sees that one living person whole. */
export function setUserPerson(actor: Actor, id: string, personId: string | null) {
  requireAccess(actor, 'access.grant')
  const db = getDb()
  db.transaction(() => {
    const account = db.select({ name: schema.user.name, role: schema.user.role, personId: schema.user.personId }).from(schema.user).where(eq(schema.user.id, id)).get()
    if (!account) throw new OpError(404, 'not found')
    assertAlive(personId)
    if (personId && db.select({ id: schema.user.id }).from(schema.user).where(and(eq(schema.user.personId, personId), ne(schema.user.id, id))).get()) throw new OpError(409, tell('This card is already linked to another account'))
    if (!personId && !account.personId) return
    db.update(schema.user).set({ personId }).where(eq(schema.user.id, id)).run()
    // What `givenToReader` looks for: an invitation of this account's own, used up as it is written and with no link anyone holds.
    const now = new Date(), invite = newId()
    if (personId) db.insert(schema.invites).values({ id: invite, tokenHash: hash(randomBytes(24).toString('base64url')), name: account.name, role: account.role, personId, userId: id, createdBy: actor.userId, createdAt: now, expiresAt: now, usedAt: now }).run()
    logAccess(actor.name, personId ? 'card_linked' : 'card_unlinked', { to: account.name })
  })
  announceChange('access')
}

export function setMyPerson(actor: Actor, personId: string | null) {
  // A reader's card decides which living person they may see, so only the owner links it.
  if (personId && !may(actor, 'card.claim')) throw new OpError(403, 'ask the owner to link your card')
  assertAlive(personId)
  // One card, one account: whoever has it already would share it with someone they never see. The owner may sort such a thing out.
  const taken = personId ? getDb().select({ id: schema.user.id }).from(schema.user).where(and(eq(schema.user.personId, personId), ne(schema.user.id, actor.userId))).get() : undefined
  if (taken && !may(actor, 'access.grant')) throw new OpError(409, tell('This card is already linked to another account. Ask the owner if it is yours'))
  getDb().update(schema.user).set({ personId }).where(eq(schema.user.id, actor.userId)).run()
  announceChange('access')
}

// What the server writes for a living person's open range follows the archive's language.
setOpenEnd(() => say('now'))
// And in the viewer's own format and language, for the person being answered.
setDateStyle(() => dateStyleNow())
