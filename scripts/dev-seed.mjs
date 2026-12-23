// Shared by `pnpm dev:local`, the browser checks (tests/ui/serve.mjs) and the review copy's launcher: the first-run seeding of an
// invented family with genogram markers and relationship lines, and the one place that marks an archive as a test archive.
// The mark (settings key `dev_seed`, see lib/dev-login.ts) is written only here, straight into the database file, never by the app.
import { createHmac } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import Database from 'better-sqlite3'

export const DEV_MARK_KEY = 'dev_seed'
export const devMarkValue = (secret, ownerId) => createHmac('sha256', secret).update(`folkbranch-dev-seed:${ownerId}`).digest('hex')

/** First-run setup through the app's own door; returns the owner's session cookie. `demo` loads the invented Sokolov family. */
export async function setupArchive(B, { name = 'Ann', familyName = 'Woods', language = 'en', demo = true, code }) {
  const r = await fetch(B + '/api/auth/family/setup', { method: 'POST', headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify({ name, familyName, language, demo, code }) })
  if (!r.ok) throw new Error('setup answered ' + r.status)
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
}

// A relationship between two people, named in either language of the demo family.
const NAMES = { Basil: ['Василий', 'Basil'], Anastasia: ['Анастасия', 'Anastasia'], Vera: ['Вера', 'Vera'], Leo: ['Лев', 'Leo'], Elijah: ['Илья', 'Elijah'] }
const TIES = [['Basil', 'Anastasia', 'close'], ['Anastasia', 'Vera', 'care'], ['Basil', 'Leo', 'conflict'], ['Elijah', 'Vera', 'close']]

/** Piles the markers of a genogram on the family's patriarch and draws a few relationship lines. */
export async function addGenogram(B, cookie) {
  const call = async (p, json, method) => {
    const x = await fetch(`${B}/api/v1/${p}`, { method: method ?? (json ? 'POST' : 'GET'), headers: { cookie, origin: B, 'content-type': 'application/json' }, body: json ? JSON.stringify(json) : undefined })
    if (!x.ok) throw new Error(`${p} ${x.status}`)
    return x.json()
  }
  const { persons } = await call('graph')
  const id = (key) => persons.find((p) => NAMES[key].includes(p.givenName))?.id
  const basil = persons.find((p) => (p.markers ?? []).some((m) => m.kind === 'patriarch'))
  if (basil) {
    const extra = [['dekulakized', '1930'], ['combat-veteran', '1877'], ['breadwinner', '1905'], ['emigrant', '1912'], ['profession-dynasty', ''], ['many-children', ''], ['state-award', '1916'], ['longevity', ''], ['chronic-illness', '1925'], ['faith-change', '1920']]
      .map(([kind, from], i) => ({ id: `dev-${i}`, kind, ...(from ? { from } : {}) }))
    await call(`persons/${basil.id}`, { markers: [...basil.markers, ...extra] }, 'PATCH')
  }
  for (const [a, b, kind] of TIES) if (id(a) && id(b)) await call('ties', { aId: id(a), bId: id(b), kind }).catch(() => {})
}

/** setupArchive + addGenogram: the whole first-run seeding. */
export async function seedFamily(B, options) {
  const cookie = await setupArchive(B, options)
  await addGenogram(B, cookie)
  return cookie
}

const open = (dataDir, readonly = false) => new Database(path.join(dataDir, 'family.db'), { readonly, fileMustExist: true, timeout: 5000 })

/** True when `dir` (links and `..` resolved) is strictly inside the repository's .local or the system's temp folder. */
export function inThrowawayPlace(dir, repoRoot) {
  const real = (p) => { const r = path.resolve(p); try { return realpathSync(r) } catch { const up = path.dirname(r); return up === r ? r : path.join(real(up), path.basename(r)) } }
  const d = real(dir)
  return [path.join(repoRoot, '.local'), os.tmpdir()].map(real).some((root) => { const rel = path.relative(root, d); return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel) })
}

/** Marks the archive in `dataDir` as a test archive: for its owner, under this secret. Throws when there is no owner,
 *  when anyone else has an account, or when anybody was ever invited: such an archive is not a throwaway one. */
export function markDevSeed(dataDir, secret) {
  if (!secret) throw new Error('the secret the app runs with is needed to mark an archive')
  const db = open(dataDir)
  try {
    const owner = db.prepare(`select id from "user" where role = 'owner' limit 1`).get()
    if (!owner) throw new Error('the archive has no owner yet')
    const accounts = db.prepare('select count(*) as n from "user"').get().n
    if (accounts !== 1) throw new Error(`the archive has ${accounts} accounts: a test archive has exactly one, the owner`)
    if (db.prepare('select count(*) as n from invites').get().n) throw new Error('the archive has invitations: a test archive has none')
    db.prepare('insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value').run(DEV_MARK_KEY, devMarkValue(secret, owner.id))
  } finally { db.close() }
}

/** True when the archive in `dataDir` carries the mark for its owner under this secret. */
export function isDevSeeded(dataDir, secret) {
  if (!existsSync(path.join(dataDir, 'family.db'))) return false
  const db = open(dataDir, true)
  try {
    const owner = db.prepare(`select id from "user" where role = 'owner' limit 1`).get()
    const mark = db.prepare('select value from settings where key = ?').get(DEV_MARK_KEY)
    return !!owner && mark?.value === devMarkValue(secret, owner.id)
  } catch { return false } finally { db.close() }
}

/** True when nothing listens on 127.0.0.1:port. */
const free = (port) => new Promise((resolve) => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen(port, '127.0.0.1', () => s.close(() => resolve(true))) })

/** The first free port from `from` on. */
export async function freePort(from) {
  for (let p = from; p < from + 200; p++) if (await free(p)) return p
  throw new Error(`no free port from ${from}`)
}
export const portIsFree = free
