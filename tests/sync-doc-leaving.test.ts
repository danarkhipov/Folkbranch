// A page closed while its last words are still on their way: an undo, a rollback and a sign-out wait for them, as they do for
// an open page (lib/save-queue.ts `flushSaves`, lib/sync/doc-provider.ts `flushDocs`), and nothing waits when nothing is owed.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserStorage, server, type } from './support/shared-pages'

const user = { id: 'u1', name: 'Anna', color: '#aaa' }
let on: ReturnType<typeof server>
let provider: typeof import('../lib/sync/doc-provider')
beforeEach(async () => {
  vi.resetModules()
  vi.stubGlobal('localStorage', browserStorage())
  on = server()
  provider = await import('../lib/sync/doc-provider')
})
afterEach(() => on.vanish())

const opened = async (id: string) => {
  const page = provider.openDoc(id, user, () => {})
  await vi.waitFor(() => { expect(page.phase()).toBe('ready'); expect(on.listening(id)).toBeGreaterThan(0) })
  return page
}
const timed = async (run: () => Promise<unknown>) => { const at = performance.now(); await run(); return performance.now() - at }

describe('a page edited together, closed at once', () => {
  it('its last words are saved and written before the undo reads the archive', async () => {
    const id = on.page('leaving-1', 'Before.')
    const page = await opened(id)
    on.lag = 150
    type(page.doc, 'Typed and closed.')
    page.destroy()
    await provider.flushDocs()
    expect(on.text(id)).toContain('Typed and closed.')
    expect(on.written(id)).toContain('Typed and closed.')
  })
  it('an open page whose words are already on their way is waited for too', async () => {
    const id = on.page('leaving-2', 'Before.')
    const page = await opened(id)
    on.lag = 200
    type(page.doc, 'Sent a moment ago.')
    await new Promise((r) => setTimeout(r, 160))
    await provider.flushDocs()
    expect(on.written(id)).toContain('Sent a moment ago.')
    page.destroy()
  })
  it('words the server has, but has not written into the page yet, are written before the undo of a page just closed', async () => {
    const id = on.page('leaving-8', 'Before.')
    const page = await opened(id)
    type(page.doc, 'Answered for, not written.')
    await vi.waitFor(() => { expect(on.text(id)).toContain('Answered for'); expect(page.pending()).toBe(false) })
    expect(on.written(id)).not.toContain('Answered for')
    page.destroy()
    await provider.flushDocs()
    expect(on.written(id)).toContain('Answered for, not written.')
  })
  it('keeps to the time limit when the server does not answer', async () => {
    const id = on.page('leaving-3', 'Before.')
    const page = await opened(id)
    on.trouble = 503
    type(page.doc, 'Waiting.')
    page.destroy()
    const took = await timed(() => provider.flushDocs(300))
    expect(took).toBeGreaterThan(250)
    expect(took).toBeLessThan(1500)
    on.trouble = undefined
    await vi.waitFor(() => expect(on.text(id)).toContain('Waiting.'), 5000)
  })
  it('undos pressed while the server is away leave no pile of writes for when it is back', async () => {
    const id = on.page('leaving-9', 'Before.')
    const page = await opened(id)
    on.trouble = 503
    type(page.doc, 'Waiting.')
    for (let i = 0; i < 5; i++) await provider.flushDocs(30)
    on.trouble = undefined
    await vi.waitFor(() => expect(on.text(id)).toContain('Waiting.'), 5000)
    await vi.waitFor(() => expect(page.pending()).toBe(false))
    await new Promise((r) => setTimeout(r, 100))
    expect(on.log.filter((l) => l === `write ${id}`).length).toBeLessThanOrEqual(1)
    page.destroy()
  })
  it('a request whose connection died in silence is given up and sent again, and the words are there once', async () => {
    const id = on.page('leaving-10', 'Before.')
    const page = await opened(id)
    const real = fetch, limit = AbortSignal.timeout
    let hung = 0
    // The first one arrives, and its answer never does.
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (!JSON.parse(String(init?.body ?? '{}')).update || hung) return real(url, init)
      hung++
      void real(url, init)
      return new Promise((_, no) => { init!.signal?.addEventListener('abort', () => no(init!.signal!.reason)) })
    })
    AbortSignal.timeout = (ms) => { expect(ms).toBeGreaterThanOrEqual(3000); return limit(50) }
    try {
      type(page.doc, 'Said once.')
      await vi.waitFor(() => { expect(hung).toBe(1); expect(page.pending()).toBe(false) }, 5000)
      expect(on.text(id).split('Said once.')).toHaveLength(2)
    } finally { AbortSignal.timeout = limit; page.destroy() }
  })
  it('a window looked at again and again does not ask a server in trouble each time; a person who asks is heard at once', async () => {
    const id = on.page('leaving-11', 'Before.')
    const page = await opened(id)
    const { session } = await import('../lib/sync/session')
    on.trouble = 503
    on.cut()
    await vi.waitFor(() => expect(on.log.filter((l) => l === `listen ${id}`).length).toBeGreaterThan(1))
    await new Promise((r) => setTimeout(r, 100))
    const before = on.asked(id), retry = (asked: boolean) => [...session.docs.values()].forEach((d) => d.retry(asked))
    for (let i = 0; i < 20; i++) { retry(false); await new Promise((r) => setTimeout(r, 10)) }
    expect(on.asked(id)).toBe(before)
    retry(true)
    await vi.waitFor(() => expect(on.asked(id)).toBeGreaterThan(before), 500)
    on.trouble = undefined
    page.destroy()
  })
  it('a page with nothing to send, open or closed, delays nothing', async () => {
    const page = await opened(on.page('leaving-4', 'Before.'))
    const other = await opened(on.page('leaving-5', 'Before.'))
    other.destroy()
    expect(await timed(() => provider.flushDocs())).toBeLessThan(200)
    expect(on.log.filter((l) => l === 'write leaving-5')).toEqual([])
    page.destroy()
  })
  it('signing out waits for it, and then has nothing to warn about', async () => {
    const id = on.page('leaving-6', 'Before.')
    vi.stubGlobal('navigator', { onLine: true })
    const page = await opened(id)
    on.lag = 150
    type(page.doc, 'Written and signed out.')
    page.destroy()
    const { unsentAtSignOut } = await import('../lib/sign-out')
    expect(await unsentAtSignOut(user.id)).toEqual({ waiting: false, lost: false })
    expect(on.text(id)).toContain('Written and signed out.')
  })
  it('the same page opened again meanwhile keeps its own state in the indicator, and is not taken for the closed one', async () => {
    const id = on.page('leaving-7', 'Before.')
    const { session } = await import('../lib/sync/session')
    const first = await opened(id)
    on.lag = 100
    type(first.doc, 'From the first.')
    first.destroy()
    const second = await opened(id)
    type(second.doc, 'From the second.')
    await vi.waitFor(() => expect(on.text(id)).toContain('From the first.'))
    await provider.flushDocs()
    expect(on.written(id)).toContain('From the second.')
    await vi.waitFor(() => expect(session.docs.size).toBe(1))
    second.destroy()
  })
})
