// Developer sign-in: opens the TEST archive as its owner with no link, on this computer only.
// It exists for `pnpm dev:local` and the browser checks. Every gate below fails closed, on every request, and the
// route answers a plain 404 for any of them. SECURITY.md lists the gates and why a server can never pass them.
import { createHmac, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { count, eq } from 'drizzle-orm'
import { getDb, schema } from './db'
import { demoOn } from './demo-mode'
import { getSetting } from './ops/app-config'
import { findOwnerId, hasUsers } from './ops/settings'
import { publicOrigins, sharedAddress } from './public-url'
import { serverSecret } from './server-secret'

/** The settings key that marks an archive as a test archive. Only `scripts/dev-seed.mjs` writes it. */
export const DEV_MARK_KEY = 'dev_seed'

/** What the mark must hold for this owner under this secret: a copied setting, or another server's archive, never matches. */
export const devMarkValue = (secret: string, ownerId: string) => createHmac('sha256', secret).update(`folkbranch-dev-seed:${ownerId}`).digest('hex')

type Env = Record<string, string | undefined>
type Headers = { get: (name: string) => string | null }

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
const LOOPBACK_ADDRESS = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/
// What a proxy, a tunnel or an edge adds. Any of these means the visitor is not on this computer.
const PROXY_HEADERS = [
  'forwarded', 'x-real-ip', 'via', 'cf-connecting-ip', 'cf-ray', 'true-client-ip', 'x-client-ip', 'x-cluster-client-ip',
  'x-original-forwarded-for', 'x-forwarded-server', 'x-forwarded-ssl', 'front-end-https', 'ngrok-trace-id',
  'x-railway-request-id', 'fly-client-ip', 'x-vercel-id', 'x-envoy-external-address',
]

/** The address the app is configured to be opened at: plain http on a loopback host, and nothing else configured. */
function addressRefusal(env: Env) {
  if (!env.BETTER_AUTH_URL) return 'the public address is not set'
  // ./folkbranch share (a tunnel) leaves BETTER_AUTH_URL alone and writes the public address next to the data.
  if (sharedAddress(env)) return 'the app is shared through a tunnel'
  const origins = publicOrigins(env)
  for (const o of origins) {
    let u: URL
    try { u = new URL(o) } catch { return 'the public address is not a URL' }
    if (u.protocol !== 'http:' || !LOOPBACK_HOST.test(u.host)) return 'the public address is not plain http on a loopback host'
  }
  return null
}

/** The path with links resolved: for the part that does not exist yet, the nearest folder that does, resolved, and the rest as written. */
const realOrResolved = (p: string): string => {
  const r = path.resolve(/*turbopackIgnore: true*/ p)
  try { return fs.realpathSync(r) } catch { const up = path.dirname(r); return up === r ? r : path.join(/*turbopackIgnore: true*/ realOrResolved(up), path.basename(r)) }
}
const inside = (child: string, root: string) => { const rel = path.relative(root, child); return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel) }

/** The only places a test archive may live: the repository's .local, the system's temp folder, and ~/.folkbranch-dev (the review copy). */
export function devDataRoots(repoRoot: string = /*turbopackIgnore: true*/ process.cwd()): string[] {
  return [path.join(/*turbopackIgnore: true*/ repoRoot, '.local'), os.tmpdir(), path.join(/*turbopackIgnore: true*/ os.homedir(), '.folkbranch-dev')].map(realOrResolved)
}

/** Where the app keeps its data must be inside one of those places, after links and `..` are resolved. A bundle or a container uses ./data or /data. */
export function dataDirRefusal(env: Env = process.env, roots: string[] = devDataRoots()): string | null {
  const dir = realOrResolved(env.RAILWAY_VOLUME_MOUNT_PATH || env.DATA_DIR || './data')
  return roots.some((r) => inside(dir, r)) ? null : 'the data folder is not in a place for test archives'
}

/** The launcher says it bound the server to loopback only (next start -H 127.0.0.1). The request headers alone prove nothing about the socket. */
function boundRefusal(env: Env) {
  if (env.FOLKBRANCH_DEV_LOGIN_BOUND !== '127.0.0.1' && env.FOLKBRANCH_DEV_LOGIN_BOUND !== '::1') return 'the launcher did not bind the server to loopback'
  if (env.HOSTNAME === '0.0.0.0' || env.HOSTNAME === '::') return 'the server listens on every interface'
  return null
}

/** Gates that do not depend on the request or on the archive: the variable, demo mode, the production build, the address. */
export function devLoginSetupRefusal(env: Env = process.env): string | null {
  if (env.FOLKBRANCH_DEV_LOGIN !== '1') return 'FOLKBRANCH_DEV_LOGIN is not set'
  if (env.FOLKBRANCH_DEMO === '1' || demoOn()) return 'demo mode is on'
  if (env.NODE_ENV === 'production' && env.FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD !== '1') return 'this is a production build'
  return boundRefusal(env) ?? dataDirRefusal(env) ?? addressRefusal(env)
}

/** Gates on who is asking: a loopback Host and a loopback connecting address, with no proxy in between. */
export function devLoginRequestRefusal(h: Headers): string | null {
  if (!LOOPBACK_HOST.test(h.get('host') ?? '')) return 'the Host header is not loopback'
  if (PROXY_HEADERS.some((name) => h.get(name))) return 'a proxy header is present'
  // Next.js itself writes X-Forwarded-For (the connecting address), -Host and -Proto on every request. What it writes is a single
  // loopback address, our own host and http. A chain, another address or another host is somebody else's doing.
  const from = h.get('x-forwarded-for')
  if (from !== null && !LOOPBACK_ADDRESS.test(from.trim())) return 'the connecting address is not loopback'
  // A page on another site that links here: the browser says so. A missing header (curl, a typed address in an old browser) is allowed.
  const site = h.get('sec-fetch-site')
  if (site !== null && site !== 'none' && site !== 'same-origin') return 'the request comes from another site'
  const forwardedHost = h.get('x-forwarded-host')
  if (forwardedHost !== null && forwardedHost !== h.get('host')) return 'X-Forwarded-Host differs from Host'
  const proto = h.get('x-forwarded-proto')
  if (proto !== null && proto !== 'http') return 'the request came over https'
  return null
}

/** The owner of a test archive, or why not. Checks the mark, which only the dev seed command writes. */
export function devLoginArchiveRefusal(): { ownerId: string } | { refusal: string } {
  const ownerId = findOwnerId()
  if (!ownerId) return { refusal: 'the archive has no owner yet' }
  const mark = getSetting(DEV_MARK_KEY)
  const want = devMarkValue(serverSecret(), ownerId)
  if (!mark || mark.length !== want.length || !timingSafeEqual(Buffer.from(mark), Buffer.from(want))) return { refusal: 'the archive is not marked as a test archive' }
  const db = getDb()
  // A test owner is made by the seed command, never from an invitation, and has no invitation of their own.
  // A throwaway archive has exactly one account, the owner, and nobody was ever invited. A real archive that anyone was invited to fails this.
  if (db.select({ n: count() }).from(schema.user).get()?.n !== 1) return { refusal: 'the archive has more than one account' }
  if (db.select({ n: count() }).from(schema.invites).get()?.n) return { refusal: 'the archive has invitations' }
  // Defence in depth only: every normal setup also gives the owner a placeholder address, so this separates nothing by itself.
  const owner = db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, ownerId)).get()
  if (!owner?.email.endsWith('@invite.invalid')) return { refusal: 'the owner has a real address' }
  return { ownerId }
}

/** The owner to sign in as, or null. The one question every caller asks; each gate answers on every call. */
export function devLoginOwner(h: Headers, env: Env = process.env): string | null {
  return devLoginWhy(h, env).ownerId ?? null
}

/** Like devLoginOwner, with the reason for a refusal: for tests and the log, never for a response. */
export function devLoginWhy(h: Headers, env: Env = process.env): { ownerId?: string; refusal?: string } {
  const a = devLoginSetupRefusal(env) ?? devLoginRequestRefusal(h)
  if (a) return { refusal: a }
  const found = devLoginArchiveRefusal()
  return 'ownerId' in found ? found : { refusal: found.refusal }
}

/** A same-origin path to go to after signing in; the root for anything else. */
export function safeNext(next: string | null): string {
  if (!next || !/^\/[^\\\s]*$/.test(next) || next.startsWith('//') || /[\u0000-\u001f]/.test(next)) return '/'
  return next
}

/** One line on start, as the instrumentation hook prints it, or null when the variable is not set. */
export function devLoginStartupLine(env: Env = process.env): { level: 'warn' | 'info'; text: string } | null {
  if (env.FOLKBRANCH_DEV_LOGIN !== '1') return null
  const why = devLoginSetupRefusal(env)
  if (why) return { level: 'warn', text: `FOLKBRANCH_DEV_LOGIN is set but ignored: ${why}.` }
  if (hasUsers()) {
    const found = devLoginArchiveRefusal()
    if ('refusal' in found) return { level: 'warn', text: `FOLKBRANCH_DEV_LOGIN is set but ignored: ${found.refusal}.` }
  }
  return { level: 'info', text: '*** DEVELOPER SIGN-IN IS ON: anyone who can open this address on this computer is signed in as the owner of this test archive. Never set FOLKBRANCH_DEV_LOGIN on a server. ***' }
}
