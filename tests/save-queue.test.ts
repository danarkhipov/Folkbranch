// The save queue as a state machine, on fake timers: nothing typed is lost, retries grow 1, 2, 4, 8, 15, then every 30 s, only
// failures that may pass are retried, the newest text is what finally lands, and a response never touches the text.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetMemoryDrafts, loadDraft } from '../lib/autosave'
import { BACKOFF_MS, classify, createSaveQueue, detachedQueue, flushSaves, onDetachedTrouble, track, type SaveQueue, type SaveState } from '../lib/save-queue'

const fail = (status?: number, retryAfter?: number) => Object.assign(new Error(`failed ${status}`), { status, retryAfter })
const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size } } as unknown as Storage
}

let queues: SaveQueue[] = []
function setup(opts: { id?: string; keepalive?: boolean } = {}) {
  const store = memory()
  let text = 'a'
  const sent: { text: string; base: number | null; at: number; keepalive: boolean; signal: AbortSignal }[] = []
  let version = 100
  /** What the server does with each request; tests change it with mockRejectedValueOnce and the like. */
  const send = vi.fn(async (...args: unknown[]) => { void args; return ++version })
  const record = (t: { content: unknown }, base: number | null, ctx: { signal: AbortSignal; keepalive: boolean }) => { sent.push({ text: t.content as string, base, at: Date.now(), keepalive: ctx.keepalive, signal: ctx.signal }); return send(t, base, ctx) }
  const states: SaveState[] = []
  const id = opts.id ?? 'p'
  const q = createSaveQueue({ id, base: 1, read: () => ({ title: 'T', content: text }), send: record, onState: (s) => states.push(s), store, delay: 10, random: () => 0.5, keepalive: () => opts.keepalive ?? false })
  queues.push(q)
  return { q, send, sent, states, store, id, type: (v: string) => { text = v; q.change() }, kinds: () => states.map((s) => s.kind), last: () => q.state() }
}
beforeEach(() => { vi.useFakeTimers(); forgetMemoryDrafts() })
afterEach(() => { queues.forEach((q) => q.dispose()); queues = []; vi.useRealTimers() })

describe('what a failure means', () => {
  it.each([[undefined, 'transient'], [0, 'transient'], [408, 'transient'], [425, 'transient'], [429, 'transient'], [500, 'transient'], [502, 'transient'], [503, 'transient'], [504, 'transient'],
    [401, 'auth'], [409, 'conflict'], [400, 'rejected'], [403, 'rejected'], [404, 'rejected'], [413, 'rejected'], [422, 'rejected'], [418, 'rejected']] as const)('status %s is %s', (status, kind) => {
    expect(classify(fail(status))).toBe(kind)
  })
  it('a thrown network error with no status is transient', () => { expect(classify(new TypeError('Failed to fetch'))).toBe('transient') })
})

describe('saving', () => {
  it('saves after a pause, once, and clears the draft only then', async () => {
    const { q, send, type, store, kinds } = setup()
    type('b'); type('c')
    expect(send).not.toHaveBeenCalled()
    expect(q.state().kind).toBe('dirty')
    await vi.advanceTimersByTimeAsync(30)
    expect(send).toHaveBeenCalledTimes(1)
    expect(loadDraft('p', undefined, store)).toBeNull()
    expect(kinds()).toEqual(['dirty', 'saving', 'saved'])
    expect(q.version()).toBe(101)
  })

  it('mirrors the text to the draft while it is unsaved, before the pause ends', async () => {
    const { send, type, store } = setup()
    type('typed just now')
    await vi.advanceTimersByTimeAsync(5)
    expect(send).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(260 - 5)
    // The pause (10 ms) is over, so it saved; type again and look inside the pause of a slow send.
    send.mockImplementation(() => new Promise(() => {}))
    type('more')
    await vi.advanceTimersByTimeAsync(300)
    expect(loadDraft('p', undefined, store)?.content).toBe('more')
  })

  it('keeps the text in the draft while the server is away, and builds each save on the last', async () => {
    const { q, send, type, store, sent } = setup()
    send.mockRejectedValueOnce(new TypeError('failed to fetch'))
    type('offline')
    await vi.advanceTimersByTimeAsync(30)
    expect(loadDraft('p', undefined, store)?.content).toBe('offline')
    expect(q.state().kind).toBe('retrying')
    expect(q.unsent()).toBe(true)
    await vi.advanceTimersByTimeAsync(1100)
    expect(sent.map((s) => s.base)).toEqual([1, 1])
    expect(loadDraft('p', undefined, store)).toBeNull()
    type('next')
    await vi.advanceTimersByTimeAsync(30)
    expect(sent.at(-1)!.base).toBe(101)
  })
})

describe('retries', () => {
  it('wait 1, 2, 4, 8, 15 s and then 30 s, for as long as the tab is open', async () => {
    const { q, send, sent, type } = setup()
    send.mockRejectedValue(new TypeError('offline'))
    type('x')
    await vi.advanceTimersByTimeAsync(15)
    const gaps: number[] = []
    for (let i = 0; i < 8; i++) {
      const before = sent.length
      const t0 = Date.now()
      while (sent.length === before) await vi.advanceTimersByTimeAsync(100)
      gaps.push(Math.round((Date.now() - t0) / 100) * 100)
    }
    expect(gaps).toEqual([1000, 2000, 4000, 8000, 15000, 30000, 30000, 30000])
    expect(BACKOFF_MS).toEqual([1000, 2000, 4000, 8000, 15000])
    expect(q.dirty()).toBe(true)
  })

  it('go from "retrying" to "stalled" once the planned tries are used, and still go on', async () => {
    const { q, send, type, sent } = setup()
    send.mockRejectedValue(fail(503))
    type('x')
    await vi.advanceTimersByTimeAsync(15)
    expect(q.state().kind).toBe('retrying')
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 100)
    expect(q.state().kind).toBe('retrying')
    await vi.advanceTimersByTimeAsync(15000 + 100)
    expect(q.state().kind).toBe('stalled')
    const n = sent.length
    await vi.advanceTimersByTimeAsync(31000)
    expect(sent.length).toBe(n + 1)
  })

  it('jitter spreads the pauses within 20 percent', async () => {
    for (const [r, want] of [[0, 800], [1, 1200]] as const) {
      const store = memory()
      const send = vi.fn(async () => { throw fail(500) })
      const q = createSaveQueue({ id: `j${r}`, base: 1, read: () => ({ title: '', content: 'x' }), send, onState: () => {}, store, delay: 0, random: () => r })
      queues.push(q)
      q.change()
      await vi.advanceTimersByTimeAsync(1)
      const s = q.state() as { retryAt: number }
      expect(s.retryAt - Date.now()).toBeGreaterThanOrEqual(want - 5)
      expect(s.retryAt - Date.now()).toBeLessThanOrEqual(want + 5)
    }
  })

  it('succeed after N failures with the LATEST text, exactly once', async () => {
    const { q, send, sent, type, store } = setup()
    send.mockRejectedValueOnce(fail(500)).mockRejectedValueOnce(fail(502)).mockRejectedValueOnce(new TypeError('x'))
    type('first')
    await vi.advanceTimersByTimeAsync(15)
    type('second'); type('third, the latest')
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 100)
    const ok = sent.filter((_, i) => i >= 3)
    expect(ok.map((s) => s.text)).toEqual(['third, the latest'])
    expect(q.state().kind).toBe('saved')
    expect(loadDraft('p', undefined, store)).toBeNull()
    await vi.advanceTimersByTimeAsync(120000)
    expect(sent.length).toBe(4)
  })

  it('honour Retry-After on a 429 and a 503, and never go faster than asked', async () => {
    const { q, send, sent, type } = setup()
    send.mockRejectedValueOnce(fail(429, 20))
    type('x')
    await vi.advanceTimersByTimeAsync(15)
    expect(q.state().kind).toBe('retrying')
    await vi.advanceTimersByTimeAsync(19000)
    expect(sent.length).toBe(1)
    await vi.advanceTimersByTimeAsync(1200)
    expect(sent.length).toBe(2)
    expect(q.state().kind).toBe('saved')
  })

  it.each([408, 429, 500, 502, 503, 504])('a %s is retried by itself', async (status) => {
    const { send, sent, type, q } = setup()
    send.mockRejectedValueOnce(fail(status))
    type('x')
    await vi.advanceTimersByTimeAsync(2000)
    expect(sent.length).toBe(2)
    expect(q.state().kind).toBe('saved')
  })

  it('a request that never answers is given up after the timeout, aborted, and tried again', async () => {
    const store = memory()
    const signals: AbortSignal[] = []
    let calls = 0
    const send = vi.fn((_t, _b, ctx: { signal: AbortSignal }) => {
      signals.push(ctx.signal)
      return ++calls === 1 ? new Promise<number>((_, rej) => ctx.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')))) : Promise.resolve(7)
    })
    const q = createSaveQueue({ id: 'h', base: 1, read: () => ({ title: '', content: 'x' }), send: send as never, onState: () => {}, store, delay: 0, timeout: 5000, random: () => 0.5 })
    queues.push(q)
    q.change()
    await vi.advanceTimersByTimeAsync(4000)
    expect(q.state().kind).toBe('saving')
    await vi.advanceTimersByTimeAsync(1500)
    expect(signals[0].aborted).toBe(true)
    expect(q.state().kind).toBe('retrying')
    expect(loadDraft('h', undefined, store)?.content).toBe('x')
    await vi.advanceTimersByTimeAsync(1100)
    expect(q.state().kind).toBe('saved')
  })

  it('go at once when the network returns or the tab is shown, not at the end of the pause', async () => {
    const { q, send, sent, type } = setup()
    send.mockRejectedValueOnce(new TypeError('offline')).mockRejectedValueOnce(new TypeError('offline'))
    type('x')
    await vi.advanceTimersByTimeAsync(15)
    await vi.advanceTimersByTimeAsync(1100)
    expect(q.state().kind).toBe('retrying')
    const n = sent.length
    q.retry()
    await vi.advanceTimersByTimeAsync(1)
    expect(sent.length).toBe(n + 1)
    expect(q.state().kind).toBe('saved')
  })

  it('never run two requests at once, whatever is pressed', async () => {
    const { q, send, type } = setup()
    let running = 0, most = 0
    send.mockImplementation(async () => { most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 100)); running--; return 5 })
    type('a')
    await vi.advanceTimersByTimeAsync(15)
    for (let i = 0; i < 5; i++) { q.retry(true); q.flush(); type(`b${i}`) }
    await vi.advanceTimersByTimeAsync(1000)
    expect(most).toBe(1)
  })
})

describe('refusals that will not pass', () => {
  it.each([403, 404, 413, 422, 400])('a %s keeps the text, stops trying, and says so', async (status) => {
    const { q, send, type, store } = setup()
    send.mockRejectedValue(fail(status))
    type('keep me')
    await vi.advanceTimersByTimeAsync(15)
    expect(q.state()).toEqual({ kind: 'rejected', status })
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(loadDraft('p', undefined, store)?.content).toBe('keep me')
    // The tab being shown or the network returning does not push a refusal again; only the person does.
    q.retry()
    await vi.advanceTimersByTimeAsync(10)
    expect(send).toHaveBeenCalledTimes(1)
    // More typing is mirrored, not sent.
    type('keep me, longer')
    await vi.advanceTimersByTimeAsync(5000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(loadDraft('p', undefined, store)?.content).toBe('keep me, longer')
    send.mockResolvedValue(9)
    q.retry(true)
    await vi.advanceTimersByTimeAsync(10)
    expect(q.state().kind).toBe('saved')
    expect(loadDraft('p', undefined, store)).toBeNull()
  })

  it('a 401 waits for the person to sign in again without leaving, keeps the draft, and goes on when the tab is shown', async () => {
    const { q, send, type, store, sent } = setup()
    send.mockRejectedValueOnce(fail(401))
    type('written before the session ended')
    await vi.advanceTimersByTimeAsync(15)
    expect(q.state().kind).toBe('auth')
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(loadDraft('p', undefined, store)?.content).toBe('written before the session ended')
    q.retry()
    await vi.advanceTimersByTimeAsync(10)
    expect(sent.length).toBe(2)
    expect(q.state().kind).toBe('saved')
  })
})

describe('typing while a save is on its way', () => {
  it('is sent next, and the answer to the older request does not mark it saved or drop the draft', async () => {
    const { q, send, sent, type, store, kinds } = setup()
    let answer!: (n: number) => void, answerSecond!: (n: number) => void
    send.mockImplementationOnce(() => new Promise<number>((r) => { answer = r }))
    send.mockImplementationOnce(() => new Promise<number>((r) => { answerSecond = r }))
    type('old')
    await vi.advanceTimersByTimeAsync(15)
    type('newer, typed during the request')
    await vi.advanceTimersByTimeAsync(300)
    answer(50)
    await vi.advanceTimersByTimeAsync(0)
    // The old answer arrived: the draft still holds the newer text until that one is confirmed.
    expect(q.dirty()).toBe(true)
    expect(loadDraft('p', undefined, store)?.content).toBe('newer, typed during the request')
    expect(sent.at(-1)!.text).toBe('newer, typed during the request')
    expect(sent.at(-1)!.base).toBe(50)
    answerSecond(51)
    await vi.advanceTimersByTimeAsync(0)
    expect(q.dirty()).toBe(false)
    expect(loadDraft('p', undefined, store)).toBeNull()
    expect(kinds().filter((k) => k === 'saved').length).toBe(1)
  })

  it('a failure of the old request keeps the newer text, and the retry sends only the newer one', async () => {
    const { q, send, sent, type } = setup()
    let reject!: (e: Error) => void
    send.mockImplementationOnce(() => new Promise<number>((_, rej) => { reject = rej }))
    type('old')
    await vi.advanceTimersByTimeAsync(15)
    type('newest')
    reject(fail(503))
    await vi.advanceTimersByTimeAsync(1200)
    expect(sent.map((s) => s.text)).toEqual(['old', 'newest'])
    expect(q.dirty()).toBe(false)
  })
})

describe('conflicts', () => {
  it('stop at a 409 until the person chooses, keeping their text', async () => {
    const { q, send, type, store, sent } = setup()
    send.mockRejectedValueOnce(fail(409))
    type('mine')
    await vi.advanceTimersByTimeAsync(50)
    expect(q.state().kind).toBe('conflict')
    type('more')
    await vi.advanceTimersByTimeAsync(60000)
    expect(send).toHaveBeenCalledTimes(1)
    expect(loadDraft('p', undefined, store)?.content).toBe('more')
    q.retry(true)
    await vi.advanceTimersByTimeAsync(10)
    expect(send).toHaveBeenCalledTimes(1)
    q.overwrite()
    await vi.advanceTimersByTimeAsync(10)
    expect(sent.at(-1)).toMatchObject({ text: 'more', base: null })
    expect(q.state().kind).toBe('saved')
    // And the next save builds on the version the overwrite made.
    type('after')
    await vi.advanceTimersByTimeAsync(30)
    expect(sent.at(-1)!.base).toBe(101)
  })
  it('can be held before a save is even tried, when the page is seen to have changed', async () => {
    const { q, send, type } = setup()
    type('mine')
    q.holdForConflict()
    await vi.advanceTimersByTimeAsync(5000)
    expect(send).not.toHaveBeenCalled()
    expect(q.state().kind).toBe('conflict')
  })
  it('dropping the text after choosing the newer one forgets it', async () => {
    const { q, send, type, store } = setup()
    send.mockRejectedValueOnce(fail(409))
    type('mine')
    await vi.advanceTimersByTimeAsync(30)
    q.discard()
    expect(loadDraft('p', undefined, store)).toBeNull()
    expect(q.dirty()).toBe(false)
    expect(q.state().kind).toBe('idle')
  })
})

describe('leaving', () => {
  it('a closed card with a failing save goes on retrying alone, and the reopened page takes the same queue', async () => {
    const { q, send, sent, type, id, store } = setup()
    send.mockRejectedValueOnce(fail(503))
    type('half a biography')
    await vi.advanceTimersByTimeAsync(15)
    q.detach()
    expect(detachedQueue(id)).toBe(q)
    await vi.advanceTimersByTimeAsync(1200)
    expect(sent.length).toBe(2)
    expect(detachedQueue(id)).toBeUndefined()
    expect(loadDraft(id, undefined, store)).toBeNull()
  })
  it('closing with text still in the pause sends it now', async () => {
    const { q, sent, type } = setup()
    type('last words')
    q.detach()
    await vi.advanceTimersByTimeAsync(1)
    expect(sent.map((s) => s.text)).toEqual(['last words'])
  })
  it('a reopened page attaches to the waiting queue and sees its state', async () => {
    const { q, send, type, id } = setup()
    send.mockRejectedValue(fail(500))
    type('x')
    await vi.advanceTimersByTimeAsync(15)
    q.detach()
    const seen: SaveState[] = []
    const again = detachedQueue(id)!
    again.attach({ read: () => ({ title: 'T', content: 'x edited' }), onState: (s) => seen.push(s) })
    expect(seen[0].kind).toBe('retrying')
    again.change()
    expect(again.peek().content).toBe('x edited')
  })
  it('hide writes the draft synchronously and sends at once, as a keepalive when the text is small', async () => {
    const { q, sent, type, store } = setup({ keepalive: true })
    type('closing tab')
    q.hide()
    expect(loadDraft('p', undefined, store)?.content).toBe('closing tab')
    await vi.advanceTimersByTimeAsync(0)
    expect(sent.length).toBe(1)
    expect(sent[0].keepalive).toBe(true)
  })
  it('flushSaves waits for open pages to be saved', async () => {
    const { q, send, type } = setup()
    send.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 200)); return 9 })
    const off = track(q)
    type('before an undo')
    let done = false
    const p = flushSaves(5000).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(100)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(300)
    await p
    expect(q.dirty()).toBe(false)
    off()
  })
  it('flushSaves waits for a page whose editor was closed with its text still on the way', async () => {
    const { q, send, type } = setup({ id: 'closed-on-its-way' })
    send.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 200)); return 9 })
    const off = track(q)
    type('closed, then undone')
    q.detach()
    off()
    let done = false
    const p = flushSaves(5000).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(100)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(150)
    expect(done).toBe(true)
    await p
    expect(q.dirty()).toBe(false)
  })
  it('flushSaves is not held up by a closed page that waits for the person, nor by one with nothing to send', async () => {
    const { q, send, type } = setup({ id: 'closed-refused' })
    send.mockRejectedValue(fail(403))
    type('refused')
    q.detach()
    await vi.advanceTimersByTimeAsync(20)
    expect(q.state().kind).toBe('rejected')
    const clean = setup({ id: 'closed-clean' })
    const off = track(clean.q)
    let done = false
    const p = flushSaves(5000).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
    await p
    off()
    q.dispose()
  })
  it('flushSaves does not wait through a failing server forever', async () => {
    const { q, send, type } = setup()
    send.mockRejectedValue(fail(503))
    const off = track(q)
    type('x')
    const p = flushSaves(5000)
    await vi.advanceTimersByTimeAsync(100)
    await p
    expect(q.dirty()).toBe(true)
    off()
  })
})

describe('a closed card never fails in silence', () => {
  it('says so when a detached save is refused, conflicts, needs a sign-in, or has used up its tries', async () => {
    for (const [status, kind] of [[403, 'rejected'], [409, 'conflict'], [401, 'auth']] as const) {
      const { q, send, type, id } = setup({ id: `closed-${status}` })
      const heard: string[] = []
      const off = onDetachedTrouble((who, s) => { if (who === id) heard.push(s.kind) })
      send.mockRejectedValue(fail(status))
      type('x')
      await vi.advanceTimersByTimeAsync(15)
      q.detach()
      await vi.advanceTimersByTimeAsync(2000)
      expect(heard).toEqual([kind])
      off()
    }
    const { q, send, type, id } = setup({ id: 'closed-stalled' })
    const heard: string[] = []
    const off = onDetachedTrouble((who, s) => { if (who === id) heard.push(s.kind) })
    send.mockRejectedValue(fail(503))
    type('x')
    await vi.advanceTimersByTimeAsync(15)
    q.detach()
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 15000 + 1000)
    expect(heard).toEqual(['stalled'])
    // Every later failed try is the same trouble: it is not said again every 30 seconds.
    await vi.advanceTimersByTimeAsync(100000)
    expect(heard).toEqual(['stalled'])
    off()
  })
})

describe('versions', () => {
  it('a page moved from this window keeps saving on top of the moved version, even with a save on its way', async () => {
    const { q, send, sent, type } = setup()
    type('b')
    await vi.advanceTimersByTimeAsync(15)
    expect(sent.at(-1)!.base).toBe(1)
    q.rebase(500)
    type('c')
    await vi.advanceTimersByTimeAsync(15)
    expect(sent.at(-1)!.base).toBe(500)
    let answer!: (n: number) => void
    send.mockImplementationOnce(() => new Promise<number>((r) => { answer = r }))
    type('d')
    await vi.advanceTimersByTimeAsync(15)
    q.rebase(800)
    answer(600)
    await vi.advanceTimersByTimeAsync(0)
    type('e')
    await vi.advanceTimersByTimeAsync(15)
    expect(sent.at(-1)!.base).toBe(800)
  })
  it('unsent says "leaving would lose it from sight" only for text a failure is holding', async () => {
    const { q, send, type } = setup()
    expect(q.unsent()).toBe(false)
    type('x')
    expect(q.unsent()).toBe(false)
    send.mockRejectedValueOnce(fail(500))
    await vi.advanceTimersByTimeAsync(15)
    expect(q.unsent()).toBe(true)
    await vi.advanceTimersByTimeAsync(1200)
    expect(q.unsent()).toBe(false)
  })
})
