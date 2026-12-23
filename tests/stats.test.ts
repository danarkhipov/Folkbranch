// The daily summary: off until the owner agrees, a small pinned payload, once a day, silent on failure.
// The fetcher is injected: nothing in this file reaches the network.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, schema } from '../lib/db'
import { getSetting, setSetting } from '../lib/ops/app-config'
import { activeBucket, ageBucket, buildPayload, CONSENT, peopleBucket, pingIfDue, rotateStatsId, setStats, startStatsTimer, statsAsk, statsBlocked, statsStatus, statsUrl, type Fetcher } from '../lib/stats'
import { ERROR_CODES, FEATURES, markActive, markError, markFailure, markRequest, markUsed, readMarks } from '../lib/stats-marks'
import { editor, loadFamily, owner, reader, SECRETS } from './fixture-family'

vi.mock('../lib/release-flags', () => ({ STATS_CONSENT: true, CHART_LOOK: false, NEW_PRINT: false }))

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
    expect(Object.keys(p).sort()).toEqual(['active', 'age', 'arch', 'assistant', 'errors', 'features', 'id', 'lang', 'os', 'people', 'run', 'v', 'version'])
    expect(Object.keys(p.features)).toEqual(['genogram', 'map', 'stories', 'print', 'import', 'export', 'links', 'assistant'])
    expect(p).toMatchObject({ v: 2, age: '0-7d', active: '0', errors: [], assistant: false, people: '1-50', lang: expect.stringMatching(/^[a-zA-Z-]{2,5}$/), run: expect.stringMatching(/^(bundle|docker|platform|dev|other)$/) })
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
    expect(statsStatus(owner)).toMatchObject({ choice: null, extended: false })
    expect(await pingIfDue({ fetcher: okFetch, env: PROD })).toBe('off')
    expect(calls).toHaveLength(0)
    expect(getSetting('stats.id')).toBeNull()
  })
  it('looking at the settings makes no id; the preview says so', () => {
    expect(statsStatus(owner).payload!.id).not.toMatch(/^[0-9a-f-]{36}$/)
    expect(getSetting('stats.id')).toBeNull()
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
    [{ FOLKBRANCH_DEMO: '1' }, 'demo'], [{ CI: 'true' }, 'ci'], [{ CI: '1' }, 'ci'], [{ NODE_ENV: 'test' }, 'dev'], [{ NODE_ENV: 'development' }, 'dev'],
    [{ FOLKBRANCH_UPDATE_CHECK: 'off' }, 'update-check-off'], [{ FOLKBRANCH_STATS_URL: 'http://evil.example/x' }, 'url'], [{ FOLKBRANCH_STATS_URL: 'not a url' }, 'url'],
  ])('%j blocks counting (%s)', async (env, why) => {
    expect(statsBlocked({ ...PROD, ...env })).toBe(why)
    setStats(owner, true)
    expect(await pingIfDue({ fetcher: okFetch, env: { ...PROD, ...env } })).toBe('blocked')
    expect(calls).toHaveLength(0)
  })
  it('a plain production install is allowed, DO_NOT_TRACK=0 does not block', () => {
    expect(statsBlocked(PROD)).toBeNull()
    expect(statsBlocked({ ...PROD, DO_NOT_TRACK: '0', CI: 'false' })).toBeNull()
  })
  it('the address is the default, or FOLKBRANCH_STATS_URL; https, or http on this machine', () => {
    expect(statsUrl({})).toBe('https://stats.folkbranch.com/v1/ping')
    expect(statsUrl({ FOLKBRANCH_STATS_URL: 'https://stats.example.org/p' })).toBe('https://stats.example.org/p')
    expect(statsUrl({ FOLKBRANCH_STATS_URL: 'http://127.0.0.1:9/p' })).toBe('http://127.0.0.1:9/p')
    expect(statsUrl({ FOLKBRANCH_STATS_URL: 'http://stats.example.org/p' })).toBeNull()
  })
  it('the blocked reason shows on the screen so the switch is not offered', () => {
    expect(['ci', 'dev', 'do-not-track', 'env']).toContain(statsStatus(owner).blocked)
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
    expect(JSON.parse(init.body).v).toBe(2)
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

describe('the question', () => {
  const ask = () => statsAsk(owner, PROD)
  const agreedToTheOldList = () => { setSetting('stats.choice', 'on'); setSetting('stats.id', 'f9c379f2-7e76-485d-a061-8915c7d11741') }

  it('is asked of the owner of an archive nobody answered for, with the message as it would be sent', () => {
    setSetting('stats.dismissed', '1') // the old card's "Not now" was not an answer
    expect(ask()).toMatchObject({ extended: false, url: 'https://stats.folkbranch.com/v1/ping', payload: { v: 2 } })
    expect(ask()!.payload.id).not.toMatch(/^[0-9a-f-]{36}$/)
    expect(getSetting('stats.id')).toBeNull()
  })
  it('is not asked of an editor, a reader or a visitor by a link', () => {
    for (const who of [editor, reader, { role: 'owner' as const, guest: {} }]) expect(statsAsk(who, PROD)).toBeNull()
  })
  it('is not asked where nothing could be sent', () => {
    for (const env of [{ CI: 'true' }, { FOLKBRANCH_TELEMETRY: 'off' }, { FOLKBRANCH_DEMO: '1' }, { DO_NOT_TRACK: '1' }]) expect(statsAsk(owner, { ...PROD, ...env })).toBeNull()
  })
  it.each([true, false])('is not asked again after an answer (%s)', (on) => {
    setStats(owner, on)
    expect(ask()).toBeNull()
    expect(getSetting('stats.consent')).toBe(CONSENT)
  })
  it('a yes to the shorter list sends nothing at all until the question is answered again', async () => {
    agreedToTheOldList()
    expect(ask()).toMatchObject({ extended: true })
    expect(statsStatus(owner)).toMatchObject({ choice: 'on', extended: true })
    expect(await pingIfDue({ fetcher: okFetch, env: PROD })).toBe('off')
    expect(calls).toHaveLength(0)
    setStats(owner, true)
    expect(ask()).toBeNull()
    expect(await pingIfDue({ fetcher: okFetch, env: PROD })).toBe('sent')
    // The same install, counted on: the answer is what changed, not the id.
    expect(JSON.parse(calls[0].init.body).id).toBe('f9c379f2-7e76-485d-a061-8915c7d11741')
  })
  it('a no from before is respected: no question', () => {
    setSetting('stats.choice', 'off')
    expect(ask()).toBeNull()
  })
})

describe('what is remembered for the summary', () => {
  const t0 = Date.parse('2026-12-14T12:00:00Z')
  const at = (days: number) => ({ now: t0 + days * DAY, env: PROD })
  const person = { tokenId: undefined }

  it('is a date and nothing else, kept for seven days', () => {
    markUsed('map', at(0))
    markError('server', at(0))
    expect(JSON.parse(getSetting('stats.use')!)).toEqual({ map: '2026-12-14' })
    expect(buildPayload('x', t0 + 6 * DAY)).toMatchObject({ features: { map: true, print: false }, errors: ['server'] })
    expect(buildPayload('x', t0 + 7 * DAY)).toMatchObject({ features: { map: false }, errors: [] })
    markUsed('print', at(8))
    expect(Object.keys(JSON.parse(getSetting('stats.use')!))).toEqual(['print'])
  })
  it('counts days with a person at work, in bands', () => {
    expect([0, 1, 2, 3, 4, 7].map(activeBucket)).toEqual(['0', '1', '2-3', '2-3', '4-7', '4-7'])
    for (const d of [0, 0, 1]) markActive(at(d))
    expect(buildPayload('x', t0 + DAY).active).toBe('2-3')
    expect(buildPayload('x', t0 + 7 * DAY).active).toBe('1')
  })
  it('the age of the install is a band', () => {
    expect([0, 7, 8, 30, 31, 180, 181, 365, 366].map(ageBucket)).toEqual(['0-7d', '0-7d', '8-30d', '8-30d', '31-180d', '31-180d', '181-365d', '181-365d', '365d+'])
    const account = (id: string, at: number) => getDb().insert(schema.user).values({ id, name: id, email: `${id}@invite.invalid`, createdAt: new Date(at), updatedAt: new Date(at) }).run()
    // The oldest account counts, not the newest.
    account('first', t0 - 400 * DAY)
    account('later', t0 - 2 * DAY)
    expect(buildPayload('x', t0).age).toBe('365d+')
    getDb().delete(schema.user).run()
  })
  it('a request marks its section; a read marks no active day, and a program or a visitor marks nothing', () => {
    markRequest(person, 'GET', 'gedcom/export', at(0))
    expect(Object.keys(readMarks('stats.use', t0))).toEqual(['export'])
    expect(readMarks('stats.days', t0)).toEqual({})
    markRequest(person, 'POST', 'sync/doc/:id', at(0))
    markRequest({ tokenId: 'k' }, 'POST', 'gedcom/import', at(0))
    markRequest({ guest: {} }, 'GET', 'stories/:id/audio', at(0))
    expect(readMarks('stats.days', t0)).toEqual({})
    expect(Object.keys(readMarks('stats.use', t0))).toEqual(['export'])
    markRequest(person, 'POST', 'shares', at(0))
    expect(Object.keys(readMarks('stats.days', t0))).toHaveLength(1)
    expect(buildPayload('x', t0).features.links).toBe(true)
  })
  it('a failure is a code from the list, never words', () => {
    markFailure('POST', 'gedcom/import', at(0))
    markFailure('PATCH', 'persons/:id', at(0))
    expect(buildPayload('x', t0).errors).toEqual(['server', 'import'])
    for (const code of buildPayload('x', t0).errors) expect(ERROR_CODES).toContain(code)
  })
  it('nothing is remembered after a no, or where counting is blocked, and a no forgets what was', () => {
    markUsed('map', at(0))
    setStats(owner, false)
    expect(getSetting('stats.use')).toBeNull()
    markUsed('map', at(0))
    markActive(at(0))
    expect(getSetting('stats.use')).toBeNull()
    expect(getSetting('stats.days')).toBeNull()
    reset()
    for (const env of [{ CI: 'true' }, { FOLKBRANCH_TELEMETRY: 'off' }, { FOLKBRANCH_DEMO: '1' }]) markUsed('map', { env: { ...PROD, ...env } })
    expect(getSetting('stats.use')).toBeNull()
  })
  it('damaged or foreign values are dropped, not sent', () => {
    setSetting('stats.use', '{"map":5,"Николай Соколов":"2026-12-14","print":"2026-12-14"}')
    setSetting('stats.errors', 'not json')
    const p = buildPayload('x', t0)
    expect(FEATURES.filter((f) => p.features[f])).toEqual(['print'])
    expect(p.errors).toEqual([])
    expect(JSON.stringify(p)).not.toContain('Соколов')
  })
})
