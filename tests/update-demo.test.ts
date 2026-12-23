// The update notice in the browser: the public demo refuses GET /api/v1/update (403), so the query must not be sent there while a
// real install still asks; and what the answers of a restarting server mean.
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { updateOutcome, updateQuery } from '../components/settings/update-notice'

const globals = globalThis as { document?: unknown; fetch: unknown }
const realFetch = globals.fetch
afterEach(() => { delete globals.document; globals.fetch = realFetch })

/** Subscribes to the query the way the hook does and returns the addresses asked for. */
async function asked(demo: boolean, enabled?: boolean) {
  globals.document = { querySelector: (sel: string) => (demo && sel === '[data-demo-banner]' ? {} : null) }
  const fetched: string[] = []
  globals.fetch = vi.fn(async (url: string) => { fetched.push(url); return new Response(JSON.stringify({ current: '1.0.0', latest: null, newer: false, how: null }), { status: 200 }) })
  const observer = new QueryObserver(new QueryClient(), updateQuery(enabled))
  const stop = observer.subscribe(() => {})
  await new Promise((r) => setTimeout(r, 20))
  stop()
  return fetched
}

describe('the update query in the demo', () => {
  it('is not sent from a demo screen, which would be refused every time', async () => {
    expect(await asked(true)).toEqual([])
  })
  it('is sent from a real install, for the owner only', async () => {
    expect(await asked(false)).toEqual(['/api/v1/update'])
    expect(await asked(false, false)).toEqual([])
  })
})

describe('the answers of a restarting server', () => {
  it('take any new version for success, also one newer than was announced', () => {
    expect(updateOutcome({ current: '1.9.1', updating: false }, '1.8.0')).toBe('done')
    expect(updateOutcome({ current: '1.9.1', updating: true }, '1.8.0')).toBe('done')
  })
  it('call it failed only when the installer has ended and the old version still answers', () => {
    expect(updateOutcome({ current: '1.8.0', updating: false }, '1.8.0')).toBe('failed')
    expect(updateOutcome({ current: '1.8.0', updating: true }, '1.8.0')).toBe('wait')
    expect(updateOutcome(null, '1.8.0')).toBe('wait')
  })
})
