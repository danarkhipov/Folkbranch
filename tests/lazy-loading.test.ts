// A lazy file that does not come (a bad line, or no line) is retried and is that window's own trouble: the page is called
// updated only when the server answers with another build, and is never reloaded into a server that does not answer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const version = (build: string) => new Response(JSON.stringify({ build, protocol: 2, minClientProtocol: 1, maxClientProtocol: 2 }))
const lost = () => Object.assign(new Error('Failed to load chunk /_next/static/chunks/x.js'), { name: 'ChunkLoadError' })
let online = true
let answer: () => Promise<Response>
const asked: string[] = []

beforeEach(() => {
  vi.resetModules()
  online = true
  asked.length = 0
  answer = async () => version('dev')
  vi.stubGlobal('navigator', { get onLine() { return online } })
  vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return answer() })
})
afterEach(() => { vi.unstubAllGlobals() })

describe('importRetry', () => {
  it('asks again after a lost file and returns what came', async () => {
    const { importRetry } = await import('../lib/import-retry')
    let tries = 0
    await expect(importRetry(async () => { if (++tries < 3) throw lost(); return 'module' }, [0, 0])).resolves.toBe('module')
    expect(tries).toBe(3)
  })
  it('gives up after the waits, and asks the server whether this build is gone', async () => {
    const { importRetry } = await import('../lib/import-retry')
    const { updateState } = await import('../lib/sync/version')
    let tries = 0
    await expect(importRetry(async () => { tries++; throw lost() }, [0, 0])).rejects.toThrow('Failed to load chunk')
    expect(tries).toBe(3)
    await vi.waitFor(() => expect(asked).toEqual(['/api/version']))
    // The same build: a bad line, not an update.
    expect(updateState()).toBe('current')
  })
  it('does not wait or ask while offline', async () => {
    const { importRetry } = await import('../lib/import-retry')
    online = false
    let tries = 0
    await expect(importRetry(async () => { tries++; throw lost() }, [5000, 5000])).rejects.toThrow()
    expect(tries).toBe(1)
    expect(asked).toEqual([])
  })
})

describe('whether the page is stale', () => {
  it('is, only when the server runs another build', async () => {
    const { checkNewBuild, updateState } = await import('../lib/sync/version')
    answer = async () => version('1.13.0-newer')
    await expect(checkNewBuild()).resolves.toBe(true)
    expect(updateState()).toBe('stale')
  })
  it.each([
    ['the server does not answer', async () => { throw new TypeError('Failed to fetch') }],
    ['a gateway answers for it', async () => new Response('', { status: 502 })],
    ['there is no such address (the static demo)', async () => new Response('<html>', { status: 404 })],
    ['the answer is not from the app', async () => new Response('<html>')],
  ])('is not when %s', async (_name, reply) => {
    const { checkNewBuild, updateState } = await import('../lib/sync/version')
    answer = reply
    await expect(checkNewBuild()).resolves.toBe(false)
    expect(updateState()).toBe('current')
  })
})

describe('reloading', () => {
  it('never reloads into a server that does not answer', async () => {
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    const { reloadSafely } = await import('../lib/sync/version')
    answer = async () => { throw new TypeError('Failed to fetch') }
    await expect(reloadSafely(async () => {})).resolves.toBe(false)
    online = false
    await expect(reloadSafely(async () => {})).resolves.toBe(false)
    expect(reload).not.toHaveBeenCalled()
    online = true
    answer = async () => new Response('{}')
    await expect(reloadSafely(async () => {})).resolves.toBe(true)
    expect(reload).toHaveBeenCalledOnce()
  })
})

describe('preparing for no connection', () => {
  it('fetches every window, the lowest rank first, and says when one did not come', async () => {
    const { lazyPart, preloadParts } = await import('../components/lazy')
    const got: string[] = []
    const Part = () => null
    lazyPart(async () => { got.push('later'); return Part }, { rank: 9 })
    lazyPart(async () => {
      got.push('card')
      // A window that brings another one along.
      lazyPart(async () => { got.push('pages'); return Part }, { rank: 2 })
      return Part
    }, { rank: 1 })
    online = false
    lazyPart(async () => { got.push('lost'); throw lost() }, { rank: 3 })
    await expect(preloadParts(async () => {})).rejects.toThrow('Failed to load chunk')
    expect(got).toEqual(['card', 'pages', 'lost', 'later'])
  })
  // A browser set to save data gets only the first windows ahead.
  it('leaves the windows above the given rank alone', async () => {
    const { lazyPart, preloadParts } = await import('../components/lazy')
    const got: number[] = []
    const Part = () => null
    for (const rank of [6, 5, 10]) lazyPart(async () => { got.push(rank); return Part }, { rank })
    await preloadParts(async () => {}, 5)
    expect(got).toEqual([5])
  })
})
