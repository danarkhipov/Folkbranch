// The doors that need no sign-in refuse a body of unstated or large size before reading it: one chunked request could
// otherwise be any size in memory, from anyone. Only the gate is exercised: nothing is written.
import { describe, expect, it, vi } from 'vitest'

process.env.BETTER_AUTH_SECRET = 's'.repeat(64)
const st = vi.hoisted(() => ({ hdrs: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => st.hdrs, cookies: async () => ({ get: () => undefined }) }))

const base = { host: 'localhost:3000', origin: 'http://localhost:3000' }
const post = (url: string, headers: Record<string, string>, body = '{}') => {
  st.hdrs = new Headers({ ...base, ...headers })
  return new Request(url, { method: 'POST', headers: st.hdrs, body })
}

describe.each([
  ['the recording link', 'http://localhost:3000/api/tell/abc', async () => (await import('../app/api/tell/[token]/route')).POST, { params: Promise.resolve({ token: 'abc' }) }, 50 * 1024 * 1024 + 2 * 1024 * 1024],
  ['the share link', 'http://localhost:3000/api/share', async () => (await import('../app/api/share/route')).POST, undefined, 1024 * 1024],
  ['sign-in', 'http://localhost:3000/api/auth/family/accept', async () => (await import('../app/api/auth/[...all]/route')).POST, undefined, 5 * 1024 * 1024],
] as const)('%s', (_name, url, load, ctx, tooBig) => {
  const run = async (headers: Record<string, string>) => ((await load()) as (r: Request, c?: unknown) => Promise<Response>)(post(url, headers), ctx)
  it('refuses a body of unstated length', async () => {
    expect((await run({ 'transfer-encoding': 'chunked' })).status).toBe(411)
  })
  // The server reads "Chunked" as it reads "chunked": so must the door.
  it('refuses it however the word is written', async () => {
    expect((await run({ 'transfer-encoding': 'Chunked' })).status).toBe(411)
  })
  it('refuses a body that says it is large', async () => {
    expect((await run({ 'content-length': String(tooBig) })).status).toBe(413)
  })
})

describe('the recording link', () => {
  it('reads nothing for a link that does not work', async () => {
    const { POST } = await import('../app/api/tell/[token]/route')
    const form = new FormData()
    form.set('audio', new File([new Uint8Array(1000)], 'voice'))
    const req = post('http://localhost:3000/api/tell/bogus', {})
    const read = vi.fn(async () => form)
    req.formData = read
    expect((await POST(req, { params: Promise.resolve({ token: 'bogus' }) })).status).toBe(404)
    expect(read).not.toHaveBeenCalled()
  })
})
