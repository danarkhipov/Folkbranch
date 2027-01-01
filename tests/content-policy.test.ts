// The browser's rule: a page runs only the app's own scripts, and calls only where the app means to.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { describe, expect, it, vi } from 'vitest'
import { FIRST_OPEN_JS, PROGRESS_JS } from '../components/ui/loader-progress'
import nextConfig from '../next.config'
import { proxy } from '../proxy'

const directive = (policy: string, name: string) => policy.split('; ').find((d) => d.startsWith(`${name} `)) ?? ''
const page = () => {
  const res = proxy(new NextRequest('http://localhost:3000/'))
  return { policy: res.headers.get('content-security-policy')!, sent: res.headers.get('x-middleware-request-content-security-policy') }
}
const hash = (script: string) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`

describe('a page\'s rule', () => {
  it('runs only scripts with this answer\'s number, and the app\'s own two by their hash', () => {
    const { policy, sent } = page()
    const scripts = directive(policy, 'script-src')
    expect(scripts).toMatch(/'nonce-[A-Za-z0-9+/]{22}=='/)
    expect(scripts).not.toContain('unsafe-inline')
    for (const script of [PROGRESS_JS, FIRST_OPEN_JS]) expect(scripts).toContain(hash(script))
    // Next reads the number for its own scripts from the request.
    expect(sent).toBe(policy)
    expect(page().policy).not.toBe(policy)
  })
  it('lets Telegram in only where signing in by Telegram is on', () => {
    expect(page().policy).not.toContain('telegram.org')
    expect(directive(page().policy, 'frame-src')).toBe("frame-src 'none'")
    vi.stubEnv('TELEGRAM_BOT_TOKEN', `123456:${'a'.repeat(35)}`)
    vi.stubEnv('TELEGRAM_BOT_NAME', 'family_bot')
    expect(directive(page().policy, 'script-src')).toContain('https://telegram.org')
    expect(directive(page().policy, 'frame-src')).toBe('frame-src https://oauth.telegram.org')
    vi.unstubAllEnvs()
  })
})

describe('the rule for everything else', () => {
  it('runs no inline script but the waiting page\'s own', async () => {
    const config = nextConfig('phase-test')
    const all = (await config.headers!())[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value
    const scripts = directive(all, 'script-src')
    expect(scripts).not.toContain('unsafe-inline')
    expect(scripts).not.toContain('telegram')
    const html = readFileSync('public/offline.html', 'utf8')
    const start = html.indexOf('<script>') + '<script>'.length
    const end = html.indexOf('</script>', start)
    expect(end).toBeGreaterThan(start)
    expect(scripts).toContain(hash(html.slice(start, end)))
  })
})
