// Anonymous install counting: off until the owner chooses, a tiny pinned payload, once a day, silent on failure.
// The fetcher is injected: nothing in this file reaches the network.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb } from '../lib/db'
import { getSetting, setSetting } from '../lib/ops/app-config'
import { buildPayload, dismissStats, peopleBucket, pingIfDue, rotateStatsId, setStats, startStatsTimer, statsBlocked, statsStatus, statsUrl, type Fetcher } from '../lib/stats'
import { editor, loadFamily, owner, reader, SECRETS } from './fixture-family'

// A production-like environment for the calls that take one: tests themselves count as "dev" and are blocked.
const PROD = { NODE_ENV: 'production' }
const DAY = 24 * 3_600_000
const calls: { url: string; init: Parameters<Fetcher>[1] }[] = []
const okFetch: Fetcher = async (url, init) => { calls.push({ url, init }); return { ok: true } }
const reset = () => { getDb().$client.prepare("DELETE FROM settings WHERE key LIKE 'stats.%'").run(); calls.length = 0 }

beforeAll(async () => { await loadFamily() })
beforeEach(reset)
afterEach(() => { vi.useRealTimers(); delete process.env.FOLKBRANCH_DEMO })

describe('the payload', () => {
  it('has exactly these fields, and no name, place, text or address in them', () => {
    setStats(owner, true)
    const p = buildPayload()
    expect(Object.keys(p).sort()).toEqual(['arch', 'assistant', 'id', 'lang', 'os', 'people', 'run', 'v', 'version'])
    expect(p).toMatchObject({ v: 1, assistant: false, people: '1-50', lang: expect.stringMatching(/^[a-zA-Z-]{2,5}$/), run: expect.stringMatching(/^(bundle|docker|platform|dev|other)$/) })
    expect(p.id).toMatch(/^[0-9a-f-]{36}$/)
    const text = JSON.stringify(p)
    for (const secret of [...SECRETS, 'Соколов', 'Тула', 'Николай', 'Ольга']) expect(text).not.toContain(secret)
  })
  it('the archive size is only a coarse bucket', () => {
    expect([0, 1, 50, 51, 500, 501, 12000].map(peopleBucket)).toEqual(['0', '1-50', '1-50', '51-500', '51-500', '500+', '500+'])
  })
  it('the assistant is a yes or no, nothing more', () => {
    setSetting('assistantEnabled', '1')
    expect(buildPayload('x').assistant).toBe(true)
    setSetting('assistantEnabled', '0')
  })
  it('the id is random, not derived from the machine or the address, and a new one can be made', () => {
    setStats(owner, true)
    const a = buildPayload().id
    expect(rotateStatsId(owner).payload!.id).not.toBe(a)
    setStats(owner, false)
    setStats(owner, true)
    expect(buildPayload().id).not.toBe(a)
  })
})

describe('the choice', () => {
  it('is off until the owner chooses: nothing is sent and no id exists', async () => {
    expect(statsStatus(owner)).toMatchObject({ choice: null, dismissed: false })
    expect(await pingIfDue({ fetcher: okFetch, env: PROD })).toBe('off')
    expect(calls).toHaveLength(0)
    expect(getSetting('stats.id')).toBeNull()
  })
  it('looking at the settings makes no id; the preview says so', () => {
    expect(statsStatus(owner).payload!.id).toMatch(/random id is made/)
    expect(getSetting('stats.id')).toBeNull()
  })
  it('"not now" hides the card and stays off', async () => {
    expect(dismissStats(owner)).toMatchObject({ dismissed: true, choice: null })
    expect(await pingIfDue({ fetcher: okFetch, env: PROD })).toBe('off')
  })
  it('switching off forgets the id and the history of sending', async () => {
    setStats(owner, true)
    await pingIfDue({ fetcher: okFetch, env: PROD })
    expect(getSetting('stats.id')).not.toBeNull()
    setStats(owner, false)
    expect(['stats.id', 'stats.lastSent', 'stats.lastResult', 'stats.lastAttempt'].map(getSetting)).toEqual([null, null, null, null])
    expect(await pingIfDue({ fetcher: okFetch, env: PROD, now: Date.now() + 5 * DAY })).toBe('off')
    expect(calls).toHaveLength(1)
  })
  it('only the owner chooses', () => {
    for (const who of [editor, reader]) {
      expect(() => setStats(who, true)).toThrow()
      expect(() => statsStatus(who)).toThrow()
      expect(() => dismissStats(who)).toThrow()
      expect(() => rotateStatsId(who)).toThrow()
    }
    expect(getSetting('stats.choice')).toBeNull()
  })
  it('the demo refuses it', () => {
    process.env.FOLKBRANCH_DEMO = '1'
    expect(() => setStats(owner, true)).toThrow(/demo/i)
  })
})

describe('the switches in the environment', () => {
  it.each([
    [{ FOLKBRANCH_TELEMETRY: 'off' }, 'env'], [{ FOLKBRANCH_TELEMETRY: 'OFF' }, 'env'], [{ FOLKBRANCH_TELEMETRY: '0' }, 'env'],
    [{ DO_NOT_TRACK: '1' }, 'do-not-track'], [{ DO_NOT_TRACK: 'true' }, 'do-not-track'],
    [{ FOLKBRANCH_DEMO: '1' }, 'demo'], [{ NODE_ENV: 'test' }, 'dev'], [{ NODE_ENV: 'development' }, 'dev'],
    [{ FOLKBRANCH_UPDATE_CHECK: 'off' }, 'update-check-off'], [{ FOLKBRANCH_STATS_URL: 'http://evil.example/x' }, 'url'], [{ FOLKBRANCH_STATS_URL: 'not a url' }, 'url'],
  ])('%j blocks counting (%s)', async (env, why) => {
    expect(statsBlocked({ ...PROD, ...env })).toBe(why)
    setStats(owner, true)
    expect(await pingIfDue({ fetcher: okFetch, env: { ...PROD, ...env } })).toBe('blocked')
    expect(calls).toHaveLength(0)
  })
  it('a plain production install is allowed, DO_NOT_TRACK=0 does not block', () => {
    expect(statsBlocked(PROD)).toBeNull()
    expect(statsBlocked({ ...PROD, DO_NOT_TRACK: '0' })).toBeNull()
  })
  it('the address is the default, or FOLKBRANCH_STATS_URL; https, or http on this machine', () => {
    expect(statsUrl({})).toBe('https://stats.folkbranch.com/v1/ping')
    expect(statsUrl({ FOLKBRANCH_STATS_URL: 'https://stats.example.org/p' })).toBe('https://stats.example.org/p')
    expect(statsUrl({ FOLKBRANCH_STATS_URL: 'http://127.0.0.1:9/p' })).toBe('http://127.0.0.1:9/p')
    expect(statsUrl({ FOLKBRANCH_STATS_URL: 'http://stats.example.org/p' })).toBeNull()
  })
  it('the blocked reason shows on the screen so the switch is not offered', () => {
    expect(['dev', 'do-not-track', 'env']).toContain(statsStatus(owner).blocked)
  })
  it('the timer is not even started where counting is blocked', () => {
    vi.useFakeTimers()
    startStatsTimer()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('the schedule and the request', () => {
  it('sends once, then waits a day, then sends again', async () => {
    setStats(owner, true)
    const t0 = 1_800_000_000_000
    expect(await pingIfDue({ fetcher: okFetch, env: PROD, now: t0 })).toBe('sent')
    expect(await pingIfDue({ fetcher: okFetch, env: PROD, now: t0 + 3_600_000 })).toBe('wait')
    expect(await pingIfDue({ fetcher: okFetch, env: PROD, now: t0 + DAY - 1 })).toBe('wait')
    expect(calls).toHaveLength(1)
    expect(await pingIfDue({ fetcher: okFetch, env: PROD, now: t0 + DAY })).toBe('sent')
    expect(calls).toHaveLength(2)
    expect(statsStatus(owner)).toMatchObject({ lastSent: t0 + DAY, lastResult: 'ok' })
  })
  it('one POST with the payload, a short timeout, no cookies, no redirects', async () => {
    setStats(owner, true)
    await pingIfDue({ fetcher: okFetch, env: PROD })
    const { url, init } = calls[0]
    expect(url).toBe('https://stats.folkbranch.com/v1/ping')
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(Object.keys(init.headers).sort()).toEqual(['content-type', 'user-agent'])
    expect(JSON.parse(init.body)).toEqual(buildPayload())
  })
  it('a dead server is quiet: no throw, and it is tried again a day later, not every hour', async () => {
    setStats(owner, true)
    const dead: Fetcher = async (url, init) => { calls.push({ url, init }); throw new TypeError('fetch failed') }
    const t0 = 1_800_000_000_000
    expect(await pingIfDue({ fetcher: dead, env: PROD, now: t0 })).toBe('failed')
    expect(await pingIfDue({ fetcher: dead, env: PROD, now: t0 + 3_600_000 })).toBe('wait')
    expect(calls).toHaveLength(1)
    expect(statsStatus(owner)).toMatchObject({ lastResult: 'failed', lastSent: null })
    expect(await pingIfDue({ fetcher: okFetch, env: PROD, now: t0 + DAY })).toBe('sent')
  })
  it('an answer that is an error is quiet too', async () => {
    setStats(owner, true)
    expect(await pingIfDue({ fetcher: async () => ({ ok: false }), env: PROD })).toBe('failed')
  })
})
