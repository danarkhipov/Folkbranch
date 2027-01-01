// The page copies kept on a device do not grow without end, and nothing typed and unconfirmed is ever among those removed.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { holdPage, KEEP_MS, KEEP_PAGES, markSynced, markUnsynced, pruneDocs, storeKey } from '../lib/sync/page-cache'

const data = new Map<string, string>()
vi.stubGlobal('localStorage', new Proxy({
  getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) },
}, { ownKeys: () => [...data.keys()], getOwnPropertyDescriptor: (_t, k) => (data.has(String(k)) ? { enumerable: true, configurable: true, value: data.get(String(k)) } : undefined) }))

const now = 1_800_000_000_000
const old = now - KEEP_MS - 1
const copy = (page: string, at: number) => { markSynced('me', page, at); data.set(`${storeKey('me', page)}:epoch`, 'e') }
/** `n` confirmed copies used more recently than anything else, so that older ones are past the kept count. */
const recent = (n: number) => { for (let i = 0; i < n; i++) copy(`recent-${i}`, now - i) }
beforeEach(() => data.clear())

describe('page copies on this device', () => {
  it('removes a confirmed copy unused for a week once forty newer ones are kept', async () => {
    recent(KEEP_PAGES)
    copy('old', old)
    const clear = vi.fn(async () => {})
    expect(await pruneDocs('me', { now, clear, locks: undefined })).toEqual(['old'])
    expect(clear).toHaveBeenCalledWith(storeKey('me', 'old'))
    expect([...data.keys()].filter((k) => k.includes(':old:'))).toEqual([])
  })
  it('keeps the last forty however old, and anything used within the week', async () => {
    for (let i = 0; i < KEEP_PAGES; i++) copy(`p${i}`, old - i)
    expect(await pruneDocs('me', { now, clear: vi.fn(), locks: undefined })).toEqual([])
    recent(KEEP_PAGES)
    copy('yesterday', now - 24 * 3600 * 1000)
    expect((await pruneDocs('me', { now, clear: vi.fn(async () => {}), locks: undefined })).includes('yesterday')).toBe(false)
  })
  it('never removes text the server has not confirmed', async () => {
    recent(KEEP_PAGES)
    copy('typed', old); markUnsynced('me', 'typed')
    copy('dirty', old); data.set(`${storeKey('me', 'dirty')}:dirty`, '1')
    // Kept by a version before the proof existed: nothing says the server has it.
    data.set(`${storeKey('me', 'earlier')}:epoch`, 'e')
    const clear = vi.fn(async () => {})
    expect(await pruneDocs('me', { now, clear, locks: undefined })).toEqual([])
    expect(clear).not.toHaveBeenCalled()
  })
  it('leaves a copy another tab has open', async () => {
    recent(KEEP_PAGES)
    copy('open', old)
    const clear = vi.fn(async () => {})
    const locks = { request: async (_name: string, _opts: unknown, cb: (lock: unknown) => unknown) => cb(null) } as unknown as LockManager
    expect(await pruneDocs('me', { now, clear, locks })).toEqual([])
    expect(clear).not.toHaveBeenCalled()
  })
  it('a page closed before the browser has given its lock does not hold it for good', async () => {
    let give = () => {}
    let held = false
    const locks = { request: async (_name: string, _opts: unknown, cb: () => Promise<void>) => { await new Promise<void>((r) => { give = r }); held = true; await cb(); held = false } } as unknown as LockManager
    const letGo = holdPage('me', 'quick', locks)
    letGo()
    give()
    await new Promise((r) => setTimeout(r))
    expect(held).toBe(false)
  })
  it('an open page stays in use, and only while the server has all of it', () => {
    vi.useFakeTimers({ now })
    try {
      copy('held', old)
      copy('typing', old); markUnsynced('me', 'typing')
      const letGo = holdPage('me', 'held', undefined), other = holdPage('me', 'typing', undefined)
      vi.advanceTimersByTime(3600 * 1000 + 1)
      expect(Number(data.get(`${storeKey('me', 'held')}:synced`))).toBeGreaterThan(now)
      expect(data.has(`${storeKey('me', 'typing')}:synced`)).toBe(false)
      letGo(); other()
    } finally { vi.useRealTimers() }
  })
})
