// Signing out on a page opened at another address than the configured one, and still refusing another site's request.
import { describe, expect, it, vi } from 'vitest'
import { GET, POST } from '../app/api/auth/[...all]/route'

const CONFIGURED = 'http://localhost:3555'
const OTHER = '127.0.0.1:3555'
// better-auth skips its origin check in a test environment, which it reads as it loads: without this nothing here is checked.
vi.hoisted(() => {
  ;(process.env as Record<string, string>).NODE_ENV = 'production'
  delete process.env.TEST
  process.env.BETTER_AUTH_URL = 'http://localhost:3555'
  process.env.SETUP_TOKEN = 'test-code'
})

const call = (path: string, origin: string, cookie = '', body: unknown = {}) =>
  POST(new Request(`${CONFIGURED}/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', host: OTHER, origin, ...(cookie ? { cookie } : {}), 'sec-fetch-site': origin === `http://${OTHER}` ? 'same-origin' : 'cross-site', 'sec-fetch-mode': 'cors' }, body: JSON.stringify(body) }))
const signedIn = async (cookie: string) => !!(await (await GET(new Request(`${CONFIGURED}/api/auth/get-session`, { headers: { cookie } }))).json())?.user

describe('signing out at another address', () => {
  it('ends the session for a request from the page at that address, and for no other site', async () => {
    const setup = await call('family/setup', `http://${OTHER}`, '', { name: 'Owner', familyName: 'Test', language: 'en', code: 'test-code' })
    expect(setup.status, await setup.clone().text()).toBe(200)
    const cookie = setup.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')

    for (const path of ['sign-out', 'revoke-other-sessions']) expect((await call(path, 'https://elsewhere.example', cookie)).status).toBe(403)
    // Only leaving is answered there: everything else still asks for the configured address.
    expect((await call('update-user', `http://${OTHER}`, cookie, { name: 'Changed' })).status).toBe(403)
    expect(await signedIn(cookie)).toBe(true)

    expect((await call('revoke-other-sessions', `http://${OTHER}`, cookie)).status).toBe(200)
    expect((await call('sign-out', `http://${OTHER}`, cookie)).status).toBe(200)
    expect(await signedIn(cookie)).toBe(false)
  })
})
