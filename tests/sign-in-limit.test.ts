// Tries at signing in are counted by an address only where a proxy writes it, and codes by mail by e-mail address too.
import { describe, expect, it, vi } from 'vitest'
import { POST } from '../app/api/auth/[...all]/route'
import { addressHeaders, clientAddress } from '../lib/client-address'

// better-auth counts tries only in production, and reads that as it loads. The mail settings switch codes on; nothing
// is ever sent, as no account has these addresses.
vi.hoisted(() => {
  ;(process.env as Record<string, string>).NODE_ENV = 'production'
  delete process.env.TEST
  Object.assign(process.env, { BETTER_AUTH_URL: 'http://localhost:3556', SMTP_HOST: '127.0.0.1', SMTP_PORT: '2525', SMTP_USER: 'mail', SMTP_PASSWORD: 'secret' })
})

const code = async (email: string, headers: Record<string, string> = {}) => {
  const url = process.env.BETTER_AUTH_URL!
  const res = await POST(new Request(`${url}/api/auth/sign-in/email-otp`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url, ...headers }, body: JSON.stringify({ email, otp: '000000' }) }))
  return res.status
}

describe('the address that is believed', () => {
  it('is the one the proxy in front writes, and none on a plain open port', () => {
    const at = (env: Record<string, string>, url: string, headers: Record<string, string>) => clientAddress(new Headers(headers), addressHeaders(env, url))
    const sent = { 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2', 'fly-client-ip': '3.3.3.3', 'cf-connecting-ip': '4.4.4.4' }
    expect(at({}, 'http://192.0.2.5:3000', sent)).toBeNull()
    expect(at({}, 'https://family.example', sent)).toBe('1.1.1.1') // the shipped Caddy
    expect(at({ RAILWAY_PROJECT_ID: 'p' }, 'https://x.up.railway.app', sent)).toBe('1.1.1.1')
    expect(at({ FLY_APP_NAME: 'a' }, 'https://a.fly.dev', sent)).toBe('3.3.3.3')
    expect(at({ RENDER: 'true' }, 'https://a.onrender.com', sent)).toBe('4.4.4.4')
    expect(at({ TRUSTED_IP_HEADER: 'X-Forwarded-For' }, 'http://lan', sent)).toBe('2.2.2.2')
    expect(at({ TRUSTED_IP_HEADER: 'none' }, 'https://family.example', sent)).toBeNull()
    expect(at({}, 'https://family.example', { 'x-forwarded-for': '2.2.2.2, 5.5.5.5' })).toBeNull()
  })
})

describe('codes by mail', () => {
  it('are limited for one e-mail address, while everyone else still gets through', async () => {
    const tries: number[] = []
    for (let i = 0; i < 12; i++) tries.push(await code('one@family.example'))
    expect(tries.slice(0, 10)).not.toContain(429)
    expect(tries.slice(10)).toEqual([429, 429])
    // The same address written another way is the same address.
    expect(await code('One@Family.example')).toBe(429)
    expect(await code('two@family.example')).not.toBe(429)
  })

  it('are limited for everybody together however many addresses a caller invents', async () => {
    let refused = 0
    for (let i = 0; i < 150 && !refused; i++) if ((await code(`n${i}@family.example`, { 'x-real-ip': `10.0.${i}.1` })) === 429) refused = i
    expect(refused).toBeGreaterThan(20)
  })

  it('behind a proxy, are limited for each caller by the address it writes', async () => {
    process.env.BETTER_AUTH_URL = 'https://family.example'
    delete (globalThis as { __familyAuth?: unknown }).__familyAuth
    const from = (ip: string, i: number) => code(`p${ip}-${i}@family.example`, { 'x-real-ip': ip })
    const first: number[] = []
    for (let i = 0; i < 7; i++) first.push(await from('198.51.100.1', i))
    expect(first.slice(0, 5)).not.toContain(429)
    expect(first.slice(5)).toEqual([429, 429])
    expect(await from('198.51.100.2', 0)).not.toBe(429)
  })
})
