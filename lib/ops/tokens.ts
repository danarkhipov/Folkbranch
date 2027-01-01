import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { endTokens, grantToken, tokenHash } from '../../scripts/grant-token.mjs'
import { getDb, schema } from '../db'
import type { Role } from '../types'
import { announceChange } from '../live'
import { removeMediaFiles } from '../storage'
import { type Actor, OpError, requireAccess } from './core'
import { getSetting, setSetting } from './app-config'
import { refuseInDemo } from '../demo-mode'
import { logAccess } from './access-log'
import { canOf } from './access-can'

const TOUCH_MS = 60_000

/** Tokens the owner lets apply bulk edits at once. Kept as a list in the settings: no table to change. */
const TRUSTED = 'tokenTrustBulk'
const trusted = (): string[] => { try { return JSON.parse(getSetting(TRUSTED) ?? '[]') } catch { return [] } }
const setTrusted = (id: string, on: boolean) => setSetting(TRUSTED, JSON.stringify([...new Set([...trusted().filter((x) => x !== id), ...(on ? [id] : [])])]))

function trust(actor: Actor, id: string, on: boolean) {
  if (trusted().includes(id) === on) return
  setTrusted(id, on)
  logAccess(actor.name, on ? 'key_trusted' : 'key_untrusted', { of: id })
}

/** What a key does, for the rules: the same for a call made with it and for the owner's list of keys. */
const keyActor = (r: typeof schema.apiTokens.$inferSelect, trustBulk: boolean): Actor => ({ userId: `token:${r.id}`, name: r.name, role: r.role as Role, personId: null, tokenId: r.id, review: r.review, trustBulk: !r.review && trustBulk })

/** A key for a program. Without `expiresInDays` it ends after the usual term; `null` is a key with no end, given only when asked for. */
export function createToken(actor: Actor, input: { name: string; role: 'reader' | 'editor'; review: boolean; trustBulk?: boolean; expiresInDays?: number | null }) {
  refuseInDemo()
  requireAccess(actor, 'token.manage')
  return getDb().transaction(() => {
    const { id, token } = grantToken(getDb().$client, { name: input.name, role: input.role, review: input.review, expiresInDays: input.expiresInDays, createdBy: actor.userId })
    logAccess(actor.name, 'key_made', { of: id, role: input.role })
    if (input.trustBulk && !input.review && input.role === 'editor') trust(actor, id, true)
    // Shown once: only the hash is kept.
    return { id, token }
  })
}

export function listTokens(actor: Actor) {
  requireAccess(actor, 'token.manage')
  const t = schema.apiTokens
  const on = new Set(trusted())
  return getDb().select().from(t).orderBy(desc(t.createdAt)).all().map((r) => {
    const a = keyActor(r, on.has(r.id))
    return { id: r.id, name: r.name, role: r.role, review: r.review, createdAt: r.createdAt, lastUsedAt: r.lastUsedAt, expiresAt: r.expiresAt, revokedAt: r.revokedAt, trustBulk: !!a.trustBulk, can: canOf(a) }
  })
}

/** The owner's choice for one editor token whose edits apply at once: whether its bulk edits do too. */
export function setTokenTrustBulk(actor: Actor, id: string, on: boolean) {
  refuseInDemo()
  requireAccess(actor, 'token.manage')
  const row = getDb().select().from(schema.apiTokens).where(eq(schema.apiTokens.id, id)).get()
  if (!row) throw new OpError(404, 'not found')
  if (on && (row.review || row.role !== 'editor')) throw new OpError(400, 'only an editor token whose edits apply at once can have its bulk edits apply at once')
  getDb().transaction(() => trust(actor, id, on))
}

export function revokeToken(actor: Actor, id: string) {
  requireAccess(actor, 'token.manage')
  if (!getDb().select({ id: schema.apiTokens.id }).from(schema.apiTokens).where(eq(schema.apiTokens.id, id)).get()) throw new OpError(404, 'not found')
  cutOff([id], actor.name)
}

/** Ends these keys and turns down what they left for review. Inside a larger change it is part of it. */
export function cutOff(ids: string[], by: string) {
  const { files } = getDb().transaction(() => {
    const t = schema.apiTokens
    for (const { id } of getDb().select({ id: t.id }).from(t).where(and(inArray(t.id, ids), isNull(t.revokedAt))).all()) logAccess(by, 'key_revoked', { of: id })
    return endTokens(getDb().$client, ids, by)
  })
  for (const id of files) void removeMediaFiles(id).catch(() => null)
  announceChange('access')
}

/** Turns "Authorization: Bearer fb_..." into an actor; null means the token is unknown or revoked. */
export function actorFromToken(token: string): Actor | null {
  const db = getDb()
  const row = db.select().from(schema.apiTokens).where(eq(schema.apiTokens.tokenHash, tokenHash(token))).get()
  const now = Date.now()
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt < now)) return null
  if (!row.lastUsedAt || now - row.lastUsedAt > TOUCH_MS) db.update(schema.apiTokens).set({ lastUsedAt: now }).where(eq(schema.apiTokens.id, row.id)).run()
  return keyActor(row, trusted().includes(row.id))
}
