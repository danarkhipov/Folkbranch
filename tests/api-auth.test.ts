// Who is asking: a key decides alone, and only a key does.
import { describe, expect, it, vi } from 'vitest'
import { guestActor, hasBearer } from '../lib/api-auth'
import { createShare, openShare, SHARE_COOKIE } from '../lib/ops/share'
import { owner } from './fixture-family'

const st = vi.hoisted(() => ({ hdrs: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => st.hdrs, cookies: async () => ({ get: () => undefined }) }))

describe('the Authorization header', () => {
  it('a key is Bearer, in any case', () => {
    for (const value of ['Bearer fb_x', 'bearer fb_x', 'Bearer', 'Bearer not two words']) expect(hasBearer(new Headers({ authorization: value })), value).toBe(true)
  })
  it('a password of a proxy in front of the app does not stand in the way of a sign-in', () => {
    const { token } = createShare(owner, { name: 'Дяде' })
    const cookie = `${SHARE_COOKIE}=${encodeURIComponent(openShare(token, undefined).cookie)}`
    expect(guestActor(new Headers({ cookie, authorization: 'Basic dXNlcjpwYXNz' }))).toBeTruthy()
    expect(guestActor(new Headers({ cookie, authorization: 'Bearer fb_nobody' }))).toBeNull()
  })
})

describe('the cookie of a view link', () => {
  it('is Secure for a visit over https, also where the configured address is not', async () => {
    const { POST } = await import('../app/api/share/route')
    const { token } = createShare(owner, { name: 'Тёте' })
    const open = async (proto: string) => {
      st.hdrs = new Headers({ host: 'x.example', origin: 'https://x.example', 'x-forwarded-proto': proto })
      return (await POST(new Request('http://localhost/api/share', { method: 'POST', headers: st.hdrs, body: JSON.stringify({ token }) }))).headers.get('set-cookie') ?? ''
    }
    expect(await open('https')).toContain('; Secure')
    expect(await open('http')).not.toContain('Secure')
  })
})
