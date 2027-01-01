// A cookie travels on its own, so every door that writes with one takes it only from the app's own pages; and the door of
// an empty install takes only its code.
import { beforeAll, describe, expect, it, vi } from 'vitest'

process.env.BETTER_AUTH_SECRET = 's'.repeat(64)
process.env.SETUP_TOKEN = 'the-setup-code'
const st = vi.hoisted(() => ({ hdrs: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => st.hdrs, cookies: async () => ({ get: () => undefined }) }))

const req = (path: string, headers: Record<string, string>, body = '{}') => {
  st.hdrs = new Headers({ host: 'localhost:3000', ...headers })
  return new Request(`http://localhost:3000${path}`, { method: 'POST', headers: st.hdrs, body })
}
const restore = async (headers: Record<string, string>) => (await import('../app/api/archive/route')).POST(req('/api/archive', { origin: 'http://localhost:3000', ...headers }, 'not a zip'))

describe('an empty install', () => {
  it('takes a copy to restore only with its code', async () => {
    expect((await restore({})).status).toBe(403)
    expect((await restore({ 'x-setup-code': 'another-code' })).status).toBe(403)
    // With the code the file itself is looked at, and this one is no archive.
    expect((await restore({ 'x-setup-code': 'the-setup-code' })).status).toBe(400)
  })
})

describe('a signed-in cookie from another site', () => {
  let cookie = ''
  beforeAll(async () => {
    const { getAuth } = await import('../lib/auth')
    const res = await getAuth().api.setup({ body: { name: 'Owner', familyName: 'Family', language: 'en', code: 'the-setup-code' }, asResponse: true, headers: new Headers() })
    cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    expect(cookie).toBeTruthy()
  })
  const foreign = () => ({ cookie, origin: 'https://elsewhere.example', 'content-type': 'application/json', 'accept-language': 'en' })
  it.each([
    ['/api/v1/persons', async () => { const m = await import('../app/api/v1/[...path]/route'); return (r: Request) => m.POST(r, { params: Promise.resolve({ path: ['persons'] }) }) }],
    ['/api/agent', async () => (await import('../app/api/agent/route')).POST],
    ['/api/agent/files', async () => (await import('../app/api/agent/files/route')).POST],
    ['/api/archive', async () => (await import('../app/api/archive/route')).POST],
    ['/api/share', async () => (await import('../app/api/share/route')).POST],
    ['/api/tell/abc', async () => { const m = await import('../app/api/tell/[token]/route'); return (r: Request) => m.POST(r, { params: Promise.resolve({ token: 'abc' }) }) }],
  ] as const)('writes nothing at %s', async (path, load) => {
    const res = await (await load())(req(path, foreign()))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'bad origin' })
  })
})
