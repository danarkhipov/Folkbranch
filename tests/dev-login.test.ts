// Developer sign-in (/dev-login): on only for a marked test archive, on this computer, when asked for twice.
// Every gate is flipped on its own and the route must answer a plain 404 with no cookie; with all of them met it signs in the owner.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { eq, ne } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

process.env.BETTER_AUTH_SECRET = 's'.repeat(64)

// The route and the API read the request's headers through Next; here they are whatever the test says.
let current = new Headers()
// notFound() throws; the tests read the digest Next gives it.
const thrown = async (f: () => Promise<Response> | Response) => { try { await f(); return null } catch (e) { return (e as { digest?: string }).digest ?? String(e) } }
const NOT_FOUND = 'NEXT_HTTP_ERROR_FALLBACK;404'
vi.mock('next/headers', () => ({ headers: async () => current, cookies: async () => ({ get: () => undefined }) }))

type Seed = { markDevSeed: (dir: string, secret: string) => void; devMarkValue: (secret: string, ownerId: string) => string }
let seed: Seed
let lib: typeof import('../lib/dev-login')
let route: typeof import('../app/dev-login/route')
let api: typeof import('../app/api/v1/[...path]/route')
let authRoute: typeof import('../app/api/auth/[...all]/route')
let db: typeof import('../lib/db')
let settings: typeof import('../lib/ops/app-config')
let ownerId = ''
let dataDir = ''

const LOCAL = { host: '127.0.0.1:3000' }
const goodEnv = () => { vi.stubEnv('FOLKBRANCH_DEV_LOGIN', '1'); vi.stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:3000'); vi.stubEnv('FOLKBRANCH_DEMO', ''); vi.stubEnv('RAILWAY_PUBLIC_DOMAIN', ''); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('FOLKBRANCH_DEV_LOGIN_BOUND', '127.0.0.1'); vi.stubEnv('HOSTNAME', '127.0.0.1') }
const mark = () => seed.markDevSeed(dataDir, process.env.BETTER_AUTH_SECRET!)

beforeAll(async () => {
  const { DATA_DIR } = await import('../lib/db')
  dataDir = DATA_DIR
  seed = (await import(/* @vite-ignore */ path.resolve('scripts/dev-seed.mjs'))) as Seed
  lib = await import('../lib/dev-login')
  route = await import('../app/dev-login/route')
  api = await import('../app/api/v1/[...path]/route')
  authRoute = await import('../app/api/auth/[...all]/route')
  db = await import('../lib/db')
  settings = await import('../lib/ops/app-config')
  const now = new Date()
  const row = (id: string, name: string, role: string, email: string) => db.getDb().insert(db.schema.user).values({ id, name, email, role, createdAt: now, updatedAt: now }).run()
  ownerId = 'dev-owner'
  row(ownerId, 'Owner', 'owner', 'o@invite.invalid')
})
const addUser = (id: string) => { const now = new Date(); db.getDb().insert(db.schema.user).values({ id, name: id, email: `${id}@invite.invalid`, role: 'editor', createdAt: now, updatedAt: now }).run() }
afterEach(() => {
  vi.unstubAllEnvs()
  db.getDb().delete(db.schema.settings).where(eq(db.schema.settings.key, lib.DEV_MARK_KEY)).run()
  db.getDb().delete(db.schema.invites).run()
  db.getDb().delete(db.schema.user).where(ne(db.schema.user.id, ownerId)).run()
  db.getDb().update(db.schema.user).set({ email: 'o@invite.invalid' }).where(eq(db.schema.user.id, ownerId)).run()
  current = new Headers()
})

/** Asks /dev-login the way a browser would: the headers given, and Next's own forwarded headers on top, as it writes them. */
async function hit(headers: Record<string, string> = LOCAL, query = '') {
  const all = { 'x-forwarded-for': '127.0.0.1', 'x-forwarded-host': headers.host ?? '', 'x-forwarded-proto': 'http', ...headers }
  current = new Headers(Object.fromEntries(Object.entries(all).filter(([, v]) => v !== '')))
  const req = new Request(`http://127.0.0.1:3000/dev-login${query}`, { headers: current })
  try {
    const res = await route.GET(req)
    return { res, cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), notFound: false }
  } catch (e) {
    if ((e as { digest?: string }).digest !== NOT_FOUND) throw e
    return { res: new Response(null, { status: 404 }), cookie: '', notFound: true }
  }
}
const users = () => db.getDb().select().from(db.schema.user).all().length

describe('with every gate met', () => {
  it('signs in the owner with a real session and goes to the root', async () => {
    goodEnv(); mark()
    const { res, cookie } = await hit()
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/')
    expect(cookie).toMatch(/session_token=/)
    // The session is the real one: the API accepts it and says who it is.
    current = new Headers({ ...LOCAL, cookie })
    const graph = await api.GET(new Request('http://127.0.0.1:3000/api/v1/graph', { headers: current }), { params: Promise.resolve({ path: ['graph'] }) })
    expect(graph.status).toBe(200)
    const me = await api.GET(new Request('http://127.0.0.1:3000/api/v1/me', { headers: current }), { params: Promise.resolve({ path: ['me'] }) })
    expect(await me.json()).toMatchObject({ id: ownerId, role: 'owner' })
  })
  it('follows ?next= only to a path on this site', async () => {
    goodEnv(); mark()
    for (const [next, to] of [['/?view=map', '/?view=map'], ['//evil.test/x', '/'], ['https://evil.test', '/'], ['/\\evil.test', '/'], ['evil', '/'], ['/a b', '/']] as const) {
      const { res } = await hit(LOCAL, `?next=${encodeURIComponent(next)}`)
      // A path only: the browser stays on the address it used, and the cookie with it.
      const loc = res.headers.get('location')!
      expect(loc.startsWith('/') && !loc.startsWith('//'), next).toBe(true)
      expect(loc, next).toBe(to)
    }
  })
  it('never signs in anyone but the owner and never makes an account', async () => {
    goodEnv(); mark()
    const before = users()
    const { cookie } = await hit()
    expect(users()).toBe(before)
    // Asking for someone else's name changes nothing.
    current = new Headers({ ...LOCAL, cookie })
    const me = await api.GET(new Request('http://127.0.0.1:3000/api/v1/me?as=dev-editor', { headers: current }), { params: Promise.resolve({ path: ['me'] }) })
    expect(await me.json()).toMatchObject({ id: ownerId, role: 'owner' })
  })
  it('makes no second session when the request already has the owner\'s', async () => {
    goodEnv(); mark()
    const first = await hit()
    const again = await hit({ ...LOCAL, cookie: first.cookie })
    expect(again.res.status).toBe(302)
    expect(again.cookie).toBe('')
    expect(again.res.headers.get('location')).toBe('/')
  })
  it('accepts Sec-Fetch-Site none and same-origin, and a request without the header', async () => {
    goodEnv(); mark()
    for (const site of ['none', 'same-origin']) expect((await hit({ ...LOCAL, 'sec-fetch-site': site })).res.status, site).toBe(302)
  })
  it('stops working the moment the mark is removed', async () => {
    goodEnv(); mark()
    expect((await hit()).res.status).toBe(302)
    db.getDb().delete(db.schema.settings).where(eq(db.schema.settings.key, lib.DEV_MARK_KEY)).run()
    const again = await hit()
    expect(again.res.status).toBe(404)
    expect(again.cookie).toBe('')
  })
})

describe('each gate on its own gives a plain 404 and no cookie', () => {
  type Case = [string, () => Record<string, string> | void]
  const refused: Case[] = [
    ['the variable is missing', () => { vi.stubEnv('FOLKBRANCH_DEV_LOGIN', '') }],
    ['the variable is not exactly 1', () => { vi.stubEnv('FOLKBRANCH_DEV_LOGIN', 'true') }],
    ['the address is https', () => { vi.stubEnv('BETTER_AUTH_URL', 'https://127.0.0.1:3000') }],
    ['the address is a public host', () => { vi.stubEnv('BETTER_AUTH_URL', 'http://family.example.org') }],
    ['the address looks like localhost but is not', () => { vi.stubEnv('BETTER_AUTH_URL', 'http://localhost.evil.test:3000') }],
    ['the address is not set', () => { vi.stubEnv('BETTER_AUTH_URL', '') }],
    ['a platform also gave a public domain', () => { vi.stubEnv('RAILWAY_PUBLIC_DOMAIN', 'family.up.railway.app') }],
    ['the Host is not loopback', () => ({ host: 'family.example.org' })],
    ['the Host is a LAN address', () => ({ host: '192.168.1.5:3000' })],
    ['the Host only starts like localhost', () => ({ host: 'localhost.evil.test' })],
    ['there is no Host', () => ({ host: '' })],
    ['X-Forwarded-For names another address', () => ({ ...LOCAL, 'x-forwarded-for': '203.0.113.9' })],
    ['X-Forwarded-For is a chain', () => ({ ...LOCAL, 'x-forwarded-for': '127.0.0.1, 203.0.113.9' })],
    ['X-Forwarded-Host differs from Host', () => ({ ...LOCAL, 'x-forwarded-host': 'family.example.org' })],
    ['X-Forwarded-Proto is https', () => ({ ...LOCAL, 'x-forwarded-proto': 'https' })],
    ['Forwarded is present', () => ({ ...LOCAL, forwarded: 'for=127.0.0.1' })],
    ['X-Real-IP is present', () => ({ ...LOCAL, 'x-real-ip': '127.0.0.1' })],
    ['CF-Connecting-IP is present', () => ({ ...LOCAL, 'cf-connecting-ip': '127.0.0.1' })],
    ['Via is present', () => ({ ...LOCAL, via: '1.1 proxy' })],
    ['a tunnel header is present', () => ({ ...LOCAL, 'ngrok-trace-id': 'x' })],
    ['the archive is not marked', () => { db.getDb().delete(db.schema.settings).where(eq(db.schema.settings.key, lib.DEV_MARK_KEY)).run() }],
    ['the mark is a plain "true"', () => { settings.setSetting(lib.DEV_MARK_KEY, 'true') }],
    ['the mark was made for another secret', () => { settings.setSetting(lib.DEV_MARK_KEY, seed.devMarkValue('another-secret', ownerId)) }],
    ['the mark was made for another owner', () => { settings.setSetting(lib.DEV_MARK_KEY, seed.devMarkValue(process.env.BETTER_AUTH_SECRET!, 'someone-else')) }],
    ['the request comes from another site', () => ({ ...LOCAL, 'sec-fetch-site': 'cross-site' })],
    ['the request comes from a sibling site', () => ({ ...LOCAL, 'sec-fetch-site': 'same-site' })],
    ['the launcher did not say it bound to loopback', () => { vi.stubEnv('FOLKBRANCH_DEV_LOGIN_BOUND', '') }],
    ['the launcher said something else', () => { vi.stubEnv('FOLKBRANCH_DEV_LOGIN_BOUND', '0.0.0.0') }],
    ['the server listens on every interface (0.0.0.0)', () => { vi.stubEnv('HOSTNAME', '0.0.0.0') }],
    ['the server listens on every interface (::)', () => { vi.stubEnv('HOSTNAME', '::') }],
    ['the data folder is ./data', () => { vi.stubEnv('DATA_DIR', '') }],
    ['the platform volume is /data', () => { vi.stubEnv('RAILWAY_VOLUME_MOUNT_PATH', '/data') }],
    ['the data folder is /data', () => { vi.stubEnv('DATA_DIR', '/data') }],
    ['the app is shared through a tunnel', () => { writeFileSync(path.join(dataDir, 'public-address'), 'https://x.trycloudflare.com') }],
    ['a second account exists', () => { addUser('dev-editor') }],
    ['somebody was invited (an invitation of nobody in particular)', () => {
      const now = new Date()
      db.getDb().insert(db.schema.invites).values({ id: 'i2', tokenHash: 'h2', name: 'Aunt', role: 'reader', createdBy: ownerId, createdAt: now, expiresAt: now }).run()
    }],
    ['the owner has a real address', () => { db.getDb().update(db.schema.user).set({ email: 'owner@example.org' }).where(eq(db.schema.user.id, ownerId)).run() }],
    ['the owner has an invitation history', () => {
      const now = new Date()
      db.getDb().insert(db.schema.invites).values({ id: 'i1', tokenHash: 'h', name: 'Owner', role: 'owner', userId: ownerId, createdBy: ownerId, createdAt: now, expiresAt: now }).run()
    }],
    ['demo mode is on', () => { vi.stubEnv('FOLKBRANCH_DEMO', '1') }],
    ['it is a production build without the second variable', () => { vi.stubEnv('NODE_ENV', 'production') }],
    ['the second variable is not exactly 1', () => { vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD', 'yes') }],
  ]
  for (const [name, flip] of refused) {
    it(`${name}`, async () => {
      goodEnv(); mark()
      const headers = flip() ?? LOCAL
      const before = users()
      const { res, cookie, notFound } = await hit(headers)
      rmSync(path.join(dataDir, 'public-address'), { force: true })
      // The app's own 404 (notFound()), with no cookie and no redirect.
      expect(notFound).toBe(true)
      expect(res.status).toBe(404)
      expect(cookie).toBe('')
      expect(users()).toBe(before)
    })
  }
  it('a production build with the second variable is fine, which is what a review copy needs', async () => {
    goodEnv(); mark()
    vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('FOLKBRANCH_DEV_LOGIN_ALLOW_PRODUCT_BUILD', '1')
    expect((await hit()).res.status).toBe(302)
  })
  it('a request with no forwarded headers at all (another server) is fine too', async () => {
    goodEnv(); mark()
    current = new Headers(LOCAL)
    expect(lib.devLoginOwner(current)).toBe(ownerId)
  })
  it('other methods are not served, and say the same thing', async () => {
    goodEnv(); mark()
    for (const m of [route.POST, route.PUT, route.PATCH, route.DELETE, route.HEAD, route.OPTIONS]) expect(await thrown(m as () => Response)).toBe(NOT_FOUND)
  })
  it('the door behind it answers exactly as an unknown auth path does, with nothing set', async () => {
    goodEnv(); mark()
    const door = await authRoute.GET(new Request('http://127.0.0.1:3000/api/auth/family/dev-session', { headers: LOCAL }))
    const unknown = await authRoute.GET(new Request('http://127.0.0.1:3000/api/auth/family/something-else', { headers: LOCAL }))
    expect(door.status).toBe(unknown.status)
    expect(door.headers.get('content-type')).toBe(unknown.headers.get('content-type'))
    expect(await door.text()).toBe(await unknown.text())
    expect(door.headers.getSetCookie()).toEqual([])
    for (const m of ['POST', 'GET']) {
      const r = await (m === 'POST' ? authRoute.POST : authRoute.GET)(new Request('http://127.0.0.1:3000/api/auth/family/dev-session/', { method: m, headers: LOCAL }))
      expect(r.status).toBe(unknown.status)
    }
  })
})

describe('the proxy that gives a refusal the app\'s own 404 page', () => {
  it('lets /dev-login through only when every gate is met, and otherwise rewrites to a page that is not there', async () => {
    const { proxy } = await import('../proxy')
    const { NextRequest } = await import('next/server')
    const ask = () => proxy(new NextRequest('http://127.0.0.1:3000/dev-login', { headers: { ...LOCAL, 'x-forwarded-for': '127.0.0.1' } }))
    goodEnv(); mark()
    expect(ask().headers.get('x-middleware-rewrite')).toBeNull()
    vi.stubEnv('FOLKBRANCH_DEV_LOGIN_BOUND', '')
    expect(ask().headers.get('x-middleware-rewrite')).toMatch(/\/no-such-page$/)
  })
})

describe('where a test archive may live', () => {
  const repo = path.resolve('.')
  const roots = () => lib.devDataRoots(repo)
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'dev-login-roots-'))
  const refusal = (dir: string | undefined) => lib.dataDirRefusal({ DATA_DIR: dir }, roots())
  it('allows the repository\'s .local, the temp folder and ~/.folkbranch-dev, and only below them', () => {
    expect(refusal(path.join(repo, '.local/dev-data'))).toBeNull()
    expect(refusal(path.join(tmp, 'data'))).toBeNull()
    expect(refusal(path.join(os.homedir(), '.folkbranch-dev/data'))).toBeNull()
    for (const bad of [undefined, './data', '/data', '/', repo, path.join(repo, 'data'), path.join(repo, '.local'), os.tmpdir(), os.homedir(), '/var/lib/folkbranch', path.join(os.homedir(), '.folkbranch-dev-evil/data')]) expect(refusal(bad), String(bad)).not.toBeNull()
  })
  it('resolves `..` before it looks', () => {
    expect(refusal(path.join(tmp, '..', '..', 'etc'))).not.toBeNull()
    expect(refusal(`${tmp}/a/../../../../data`)).not.toBeNull()
    expect(refusal(`${tmp}/a/../data`)).toBeNull()
  })
  it('follows a link out of an allowed place, and a link into one', () => {
    const out = path.join(tmp, 'link-out'), into = path.join(repo, 'node_modules', '.dev-login-test-link')
    symlinkSync(path.join(repo, 'scripts'), out)
    expect(refusal(out)).not.toBeNull()
    expect(refusal(path.join(out, 'data'))).not.toBeNull()
    rmSync(into, { force: true })
    mkdirSync(path.join(tmp, 'real'), { recursive: true })
    symlinkSync(path.join(tmp, 'real'), into)
    expect(refusal(into)).toBeNull()
    rmSync(into, { force: true })
  })
  // Its own folder only: the temp folder is shared with every other run on the computer, and a run in another checkout
  // may be in the middle of using a folder of the same prefix.
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))
})

describe('pnpm dev:mark', () => {
  const run = (dir: string, ...flags: string[]) => {
    try {
      const out = execFileSync(process.execPath, ['scripts/dev-mark.mjs', ...flags], { encoding: 'utf8', stdio: 'pipe', env: { PATH: process.env.PATH, TMPDIR: os.tmpdir(), DATA_DIR: dir, BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET, BETTER_AUTH_URL: 'http://127.0.0.1:3000' } as unknown as NodeJS.ProcessEnv })
      return { ok: true, text: out }
    } catch (e) { return { ok: false, text: String((e as { stderr?: string }).stderr) } }
  }
  const marked = () => !!settings.getSetting(lib.DEV_MARK_KEY)
  const FLAG = '--i-understand-this-is-not-a-real-archive'
  it('marks a throwaway archive: one account, no invitations, in the temp folder', () => {
    expect(run(dataDir).ok).toBe(true)
    expect(marked()).toBe(true)
  })
  it('refuses a folder outside .local and the temp folder, unless told, and then only the location check is lifted', () => {
    const outside = path.resolve('scripts')
    expect(run(outside).text).toMatch(/not inside/)
    expect(run(outside, FLAG).text).not.toMatch(/not inside/)
  })
  it('refuses an archive with a second account, flag or no flag', () => {
    addUser('dev-editor')
    for (const flags of [[], [FLAG]]) { const r = run(dataDir, ...flags); expect(r.ok).toBe(false); expect(r.text).toMatch(/accounts/) }
    expect(marked()).toBe(false)
  })
  it('refuses an archive that has any invitation, flag or no flag', () => {
    const now = new Date()
    db.getDb().insert(db.schema.invites).values({ id: 'i3', tokenHash: 'h3', name: 'Aunt', role: 'reader', createdBy: ownerId, createdAt: now, expiresAt: now }).run()
    for (const flags of [[], [FLAG]]) { const r = run(dataDir, ...flags); expect(r.ok).toBe(false); expect(r.text).toMatch(/invitations/) }
    expect(marked()).toBe(false)
  })
})

describe('the start-up line', () => {
  it('says nothing when the variable is not set, warns once and ignores it when a gate fails, and is loud when all is well', () => {
    goodEnv(); mark()
    vi.stubEnv('FOLKBRANCH_DEV_LOGIN', '')
    expect(lib.devLoginStartupLine()).toBeNull()
    goodEnv()
    expect(lib.devLoginStartupLine()).toMatchObject({ level: 'info', text: expect.stringContaining('DEVELOPER SIGN-IN IS ON') })
    vi.stubEnv('BETTER_AUTH_URL', 'https://family.example.org')
    expect(lib.devLoginStartupLine()).toMatchObject({ level: 'warn', text: expect.stringContaining('ignored') })
    goodEnv(); vi.stubEnv('FOLKBRANCH_DEMO', '1')
    expect(lib.devLoginStartupLine()?.level).toBe('warn')
    goodEnv(); vi.stubEnv('NODE_ENV', 'production')
    expect(lib.devLoginStartupLine()?.level).toBe('warn')
    goodEnv(); db.getDb().delete(db.schema.settings).where(eq(db.schema.settings.key, lib.DEV_MARK_KEY)).run()
    expect(lib.devLoginStartupLine()).toMatchObject({ level: 'warn', text: expect.stringContaining('not marked') })
  })
  it('the seed command and the app compute the same mark', () => {
    expect(seed.devMarkValue('k', 'o')).toBe(lib.devMarkValue('k', 'o'))
  })
})

describe('the files that deploy the app', () => {
  const names = /(^|\/)(Dockerfile[^/]*|docker-compose[^/]*\.ya?ml|compose[^/]*\.ya?ml|fly\.toml|render\.yaml|railway\.(json|toml)|install\.(sh|ps1)|folkbranch(\.cmd|\.ps1)?|docker-entrypoint\.sh|Caddyfile|make-bundle\.mjs|folkbranch\.mjs)$|^\.github\/workflows\/|^npm\//
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => names.test(f))
  it('never set the developer sign-in variables', () => {
    expect(files).toEqual(expect.arrayContaining(['Dockerfile', 'docker-compose.yml', 'fly.toml', 'render.yaml', 'install.sh', 'install.ps1', 'folkbranch', 'scripts/make-bundle.mjs']))
    const hits = files.filter((f) => /FOLKBRANCH_DEV_LOGIN|dev-login|dev_seed/i.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
})
