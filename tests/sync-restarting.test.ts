// "The server is updating or restarting": told apart from offline and from healthy (lib/sync/restarting.ts), never stuck.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PROBE_MS, restartingState, RESTART_AFTER_MS, serverDown } from '../lib/sync/restarting'

describe('restartingState', () => {
  const at = 10_000
  it('a healthy server is healthy', () => expect(restartingState({ online: true, failingSince: null, now: at })).toBe('healthy'))
  it('a browser that is offline is offline, whatever the requests did', () => {
    expect(restartingState({ online: false, failingSince: null, now: at })).toBe('offline')
    expect(restartingState({ online: false, failingSince: 0, now: at })).toBe('offline')
  })
  it('an online browser with a failing server is restarting only after the delay', () => {
    expect(restartingState({ online: true, failingSince: at - 1000, now: at })).toBe('healthy')
    expect(restartingState({ online: true, failingSince: at - (RESTART_AFTER_MS - 1), now: at })).toBe('healthy')
    expect(restartingState({ online: true, failingSince: at - RESTART_AFTER_MS, now: at })).toBe('restarting')
    expect(restartingState({ online: true, failingSince: at - 60_000, now: at })).toBe('restarting')
  })
})

describe('serverDown', () => {
  it('network failures and 502/503/504 mean the server is not up; other answers do not', () => {
    expect(serverDown({ failed: true })).toBe(true)
    for (const status of [502, 503, 504]) expect(serverDown({ status })).toBe(true)
    for (const status of [200, 204, 401, 404, 409, 426, 429, 500]) expect(serverDown({ status })).toBe(false)
  })
})

describe('the store', () => {
  let online = true
  const handlers: Record<string, () => void> = {}
  let isRestarting: () => boolean, reportServer: (r: { status?: number; failed?: boolean }) => void, resetRestarting: () => void, subscribeRestarting: (f: () => void) => () => void
  beforeEach(async () => {
    vi.useFakeTimers()
    online = true
    // The module listens on window and reads navigator: small doubles, set before it loads.
    vi.stubGlobal('window', { addEventListener: (t: string, f: () => void) => { handlers[t] = f } })
    vi.stubGlobal('navigator', { get onLine() { return online } })
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    vi.resetModules()
    ;({ isRestarting, reportServer, resetRestarting, subscribeRestarting } = await import('../lib/sync/restarting'))
    resetRestarting()
  })
  afterEach(() => { resetRestarting(); vi.useRealTimers(); vi.unstubAllGlobals() })

  it('shows after the delay of failures, by itself, and clears on the first answer that works', () => {
    const seen: boolean[] = []
    subscribeRestarting(() => seen.push(isRestarting()))
    reportServer({ failed: true })
    expect(isRestarting()).toBe(false)
    vi.advanceTimersByTime(RESTART_AFTER_MS - 100)
    expect(isRestarting()).toBe(false)
    vi.advanceTimersByTime(300)
    expect(isRestarting()).toBe(true)
    reportServer({ status: 200 })
    expect(isRestarting()).toBe(false)
    expect(seen).toEqual([true, false])
  })

  it('a quick hiccup never shows, and one that works in between starts the count again (hysteresis)', () => {
    reportServer({ status: 503 })
    vi.advanceTimersByTime(3000)
    reportServer({ status: 200 })
    vi.advanceTimersByTime(3000)
    reportServer({ status: 503 })
    vi.advanceTimersByTime(3000)
    expect(isRestarting()).toBe(false)
    vi.advanceTimersByTime(1500)
    expect(isRestarting()).toBe(true)
  })

  it('more failures do not push the start later', () => {
    reportServer({ failed: true })
    vi.advanceTimersByTime(2000)
    reportServer({ status: 503 })
    vi.advanceTimersByTime(2100)
    expect(isRestarting()).toBe(true)
  })

  it('is not shown while the browser is offline, and comes back to the wording of a restart when it is online again', () => {
    reportServer({ failed: true })
    online = false
    vi.advanceTimersByTime(10_000)
    expect(isRestarting()).toBe(false)
    online = true
    handlers.online()
    expect(isRestarting()).toBe(true)
  })

  it('asks the server itself while it lasts, so it clears with no other traffic, and stops asking afterwards', async () => {
    const f = vi.fn().mockRejectedValueOnce(new TypeError('x')).mockRejectedValueOnce(new TypeError('x')).mockResolvedValue({ status: 200 })
    vi.stubGlobal('fetch', f)
    reportServer({ failed: true })
    vi.advanceTimersByTime(RESTART_AFTER_MS + 50)
    expect(isRestarting()).toBe(true)
    await vi.advanceTimersByTimeAsync(PROBE_MS) // (the probes began with the first failure: this is the second) fails: still down
    expect(isRestarting()).toBe(true)
    await vi.advanceTimersByTimeAsync(PROBE_MS) // answers: back
    expect(isRestarting()).toBe(false)
    const calls = f.mock.calls.length
    await vi.advanceTimersByTimeAsync(PROBE_MS * 5)
    expect(f.mock.calls.length).toBe(calls)
  })

  it('a server that takes the question and never answers is asked again only when the first try is over', async () => {
    const limits: number[] = []
    const f = vi.fn((_url: string, init: RequestInit) => new Promise((_, no) => { init.signal?.addEventListener('abort', () => no(init.signal!.reason)) }))
    vi.stubGlobal('fetch', f)
    const limit = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => { limits.push(ms); const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal })
    try {
      reportServer({ failed: true })
      await vi.advanceTimersByTimeAsync(PROBE_MS + 9000)
      expect(f).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(f.mock.calls.length).toBeGreaterThan(3)
      expect(f.mock.calls.length).toBeLessThanOrEqual(7)
      expect(limits.every((ms) => ms === 10_000)).toBe(true)
    } finally { limit.mockRestore() }
  })

  it('a 503 from the version probe keeps it going (migrating), 200 ends it', async () => {
    const f = vi.fn().mockResolvedValueOnce({ status: 503 }).mockResolvedValueOnce({ status: 503 }).mockResolvedValue({ status: 200 })
    vi.stubGlobal('fetch', f)
    reportServer({ status: 503 })
    await vi.advanceTimersByTimeAsync(RESTART_AFTER_MS + 50)
    expect(isRestarting()).toBe(true)
    await vi.advanceTimersByTimeAsync(PROBE_MS)
    expect(isRestarting()).toBe(true)
    await vi.advanceTimersByTimeAsync(PROBE_MS)
    expect(isRestarting()).toBe(false)
  })
})

