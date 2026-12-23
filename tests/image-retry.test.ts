// A portrait or thumbnail lost while the line was down comes back by itself; until then a quiet stand-in, no broken mark.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLANK, RETRY_AFTER_MS, pictureSeen, watchPictures } from '../lib/image-retry'

function img(src: string) {
  const attrs: Record<string, string> = { src }
  return { tagName: 'IMG', dataset: {} as Record<string, string>, isConnected: true, complete: false, naturalWidth: 0, getAttribute: (n: string) => attrs[n] ?? null, setAttribute: (n: string, v: string) => { attrs[n] = v } }
}
type Img = ReturnType<typeof img>
function page() {
  const doc = Object.assign(new EventTarget(), { images: [] as Img[], hidden: false })
  const win = Object.assign(new EventTarget(), { navigator: { onLine: true } })
  const fail = (el: Img) => { const e = new Event('error'); Object.defineProperty(e, 'target', { value: el }); doc.dispatchEvent(e) }
  return { doc, win, fail }
}
let reachable = false
const probe = vi.fn(async () => reachable)
const AVATAR = '/api/v1/persons/a/avatar?v=1', THUMB = '/api/v1/media/m/file?size=thumb'

beforeEach(() => { vi.useFakeTimers(); reachable = false; probe.mockClear() })
afterEach(() => { vi.useRealTimers() })

describe('pictures lost on a bad line', () => {
  it('show a stand-in, and come back when the connection does', async () => {
    const { doc, win, fail } = page()
    const face = img(AVATAR), tile = img(THUMB)
    const stop = watchPictures({ document: doc as never, window: win as never, probe })
    fail(face); fail(tile)
    expect(face.getAttribute('src')).toBe(BLANK)
    expect(tile.getAttribute('src')).toBe(BLANK)
    reachable = true
    win.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(face.getAttribute('src')).toBe(AVATAR)
    expect(tile.getAttribute('src')).toBe(THUMB)
    stop()
  })
  it('are asked for again after pauses, with no event at all', async () => {
    const { doc, win, fail } = page()
    const face = img(AVATAR)
    watchPictures({ document: doc as never, window: win as never, probe })
    fail(face)
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS[0])
    expect(probe).toHaveBeenCalledTimes(1)
    reachable = true
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS[1])
    expect(face.getAttribute('src')).toBe(AVATAR)
  })
  it('are let go when the server says it has no such picture: the stand-in stays and nothing is asked again', async () => {
    const { doc, win, fail } = page()
    const face = img(AVATAR)
    const gone = vi.fn(async () => 'gone' as const)
    watchPictures({ document: doc as never, window: win as never, probe: gone })
    fail(face)
    await vi.advanceTimersByTimeAsync(600_000)
    win.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(gone).toHaveBeenCalledTimes(1)
    expect(face.getAttribute('src')).toBe(BLANK)
  })
  it('uncover a photo only once it is decoded, and cover it again when a newer one is lost', async () => {
    const { doc, win, fail } = page()
    const box = { dataset: {} as Record<string, string> }
    let decoded = () => {}
    const face = Object.assign(img('/api/v1/persons/c/avatar?v=1'), { parentElement: box, classList: { contains: (c: string) => c === 'portrait-photo' }, naturalWidth: 1, decode: () => new Promise<void>((r) => { decoded = r }) })
    watchPictures({ document: doc as never, window: win as never, probe })
    const e = new Event('load'); Object.defineProperty(e, 'target', { value: face }); doc.dispatchEvent(e)
    await vi.advanceTimersByTimeAsync(0)
    expect(box.dataset.here).toBeUndefined()
    expect(pictureSeen('/api/v1/persons/c/avatar?v=1')).toBe(false)
    decoded()
    await vi.advanceTimersByTimeAsync(0)
    expect(box.dataset.here).toBe('')
    expect(pictureSeen('/api/v1/persons/c/avatar?v=1')).toBe(true)
    face.setAttribute('src', '/api/v1/persons/c/avatar?v=2')
    fail(face)
    expect(box.dataset.here).toBeUndefined()
  })
  it('leave alone a picture that was changed meanwhile, one of another origin, and one that reports its own errors', async () => {
    const { doc, win, fail } = page()
    const moved = img(AVATAR), outside = img('https://tile.example/1.png'), viewer = img(THUMB)
    viewer.dataset.ownErrors = ''
    watchPictures({ document: doc as never, window: win as never, probe })
    fail(moved); fail(outside); fail(viewer)
    expect(outside.getAttribute('src')).toBe('https://tile.example/1.png')
    expect(viewer.getAttribute('src')).toBe(THUMB)
    moved.setAttribute('src', '/api/v1/persons/b/avatar?v=2')
    reachable = true
    win.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(moved.getAttribute('src')).toBe('/api/v1/persons/b/avatar?v=2')
  })
})
