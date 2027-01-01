// Who gave or took what access, and when. A line is written beside each act (settings.ts, tokens.ts, share.ts, story links, the
// assistant's switches) and never changed or removed. Each is a row of its own in the settings table: it goes with every copy of the
// archive and comes back with a restore, and a version that does not know these rows leaves them alone.
// A line holds account names, roles and ids. Never a token, an address, or the name of a relative somebody typed for a link: what a
// link or a key is called is looked up when the log is read.
import { gte, lt, and, desc, inArray } from 'drizzle-orm'
import { getDb, schema } from '../db'
import type { Role } from '../types'
import { addSetting, getSetting, setSetting } from './app-config'
import { type Actor, newId, requireAccess } from './core'

export const ACCESS_ACTS = ['invited', 'sign_in_link', 'invite_cancelled', 'role', 'removed', 'signed_out', 'card_linked', 'card_unlinked', 'key_made', 'key_trusted', 'key_untrusted', 'key_revoked',
  'link_made', 'link_closed', 'story_link_made', 'story_link_closed', 'assistant_on', 'assistant_off', 'readers_on', 'readers_off'] as const
export type AccessAct = (typeof ACCESS_ACTS)[number]

interface Line { what: AccessAct; by: string; /** The invitation, key or link it was about. */ of?: string; /** The account's name. */ to?: string; from?: Role; role?: Role }
/** A line as the screen reads it. `by` is null where nobody wrote down who it was, and `server` for the server's own command line and a restore. */
export interface AccessLine { at: number; what: AccessAct; by: string | null; server?: boolean; to: string; from?: Role; role?: Role }

const PREFIX = 'accessLog:'
const SHOWN = 200
const keyAt = (at: number) => `${PREFIX}${String(at).padStart(14, '0')}`
const mine = () => { const s = schema.settings; return getDb().select().from(s).where(and(gte(s.key, PREFIX), lt(s.key, 'accessLog;'))) }

/** Writes one line. Call it inside the transaction of the act itself, so neither is ever there without the other. */
export function logAccess(by: string, what: AccessAct, about: Omit<Line, 'what' | 'by'> = {}) {
  const last = mine().orderBy(desc(schema.settings.key)).limit(1).get()
  // Two acts of one moment keep their order.
  const at = Math.max(Date.now(), last ? Number(last.key.slice(PREFIX.length).split(':')[0]) + 1 : 0)
  addSetting(`${keyAt(at)}:${newId()}`, JSON.stringify({ what, by, ...about } satisfies Line))
}

/** Whether the assistant is on, and whether readers may ask it: the one way a person changes either. */
export function setAssistantAccess(actor: Actor, to: { on?: boolean; readers?: boolean }) {
  getDb().transaction(() => {
    for (const [key, want, acts] of [['assistantEnabled', to.on, ['assistant_off', 'assistant_on']], ['assistantForReaders', to.readers, ['readers_off', 'readers_on']]] as const) {
      if (want === undefined) continue
      const was = getSetting(key) === '1'
      setSetting(key, want ? '1' : '0')
      if (was !== want) logAccess(actor.name, acts[want ? 1 : 0])
    }
  })
}

/** What rows made before the log, or past the app (the command line), say by themselves: when each was made and closed, and by whom if known. */
function fromRows(written: Set<string>): AccessLine[] {
  const db = getDb()
  const users = new Map(db.select({ id: schema.user.id, name: schema.user.name }).from(schema.user).all().map((u) => [u.id, u.name]))
  const out: AccessLine[] = []
  const add = (id: string, what: AccessAct, at: number | null, by: string | null, more: Pick<AccessLine, 'to' | 'role'>) => {
    if (!at || written.has(`${what}:${id}`)) return
    const server = by === 'cli' || by === 'restore'
    out.push({ at, what, by: server || !by ? null : users.get(by) ?? null, ...(server ? { server } : {}), ...more })
  }
  // One used as it was made is no link: it only says whose card it is (setUserPerson).
  for (const i of db.select().from(schema.invites).all()) if (i.usedAt?.getTime() !== i.createdAt.getTime()) add(i.id, i.userId ? 'sign_in_link' : 'invited', i.createdAt.getTime(), i.createdBy, { to: i.name, role: i.role as Role })
  for (const [table, made, closed] of [[schema.apiTokens, 'key_made', 'key_revoked'], [schema.shareLinks, 'link_made', 'link_closed']] as const) {
    for (const r of db.select({ id: table.id, name: table.name, by: table.createdBy, at: table.createdAt, end: table.revokedAt }).from(table).all()) {
      add(r.id, made, r.at, r.by, { to: r.name })
      add(r.id, closed, r.end, null, { to: r.name })
    }
  }
  const q = schema.storyRequests
  for (const r of db.select({ id: q.id, by: q.createdBy, at: q.createdAt, end: q.revokedAt }).from(q).all()) {
    add(r.id, 'story_link_made', r.at, r.by, { to: '' })
    add(r.id, 'story_link_closed', r.end, null, { to: '' })
  }
  return out
}

/** The newest lines first. */
export function readAccessLog(actor: Actor): AccessLine[] {
  requireAccess(actor, 'access.read')
  const lines = mine().all().flatMap((r) => { try { return [{ at: Number(r.key.slice(PREFIX.length).split(':')[0]), ...(JSON.parse(r.value) as Line) }] } catch { return [] } })
  const db = getDb()
  const ids = lines.flatMap((l) => l.of ?? [])
  const names = new Map([schema.apiTokens, schema.shareLinks].flatMap((t) => db.select({ id: t.id, name: t.name }).from(t).where(inArray(t.id, ids)).all().map((r) => [r.id, r.name] as const)))
  const written = new Set(lines.flatMap((l) => (l.of ? [`${l.what}:${l.of}`] : [])))
  return [...lines.map(({ of, to, ...l }): AccessLine => ({ ...l, to: to ?? names.get(of ?? '') ?? '' })), ...fromRows(written)].sort((a, b) => b.at - a.at).slice(0, SHOWN)
}
