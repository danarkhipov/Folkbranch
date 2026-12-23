// What nobody has asked for yet waits until the page is left alone (lib/hands-off.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); vi.stubGlobal('window', new EventTarget()) })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('a page left alone', () => {
  it('the pauses between the strokes of a zoom are not it', async () => {
    const { handsOff, watchHands, STILL_MS } = await import('../lib/hands-off')
    watchHands()
    let free = false
    void handsOff().then(() => { free = true })
    for (let i = 0; i < 6; i++) { await vi.advanceTimersByTimeAsync(STILL_MS - 400); window.dispatchEvent(new Event(i % 2 ? 'wheel' : 'touchmove')); expect(free).toBe(false) }
    await vi.advanceTimersByTimeAsync(STILL_MS - 100)
    expect(free).toBe(false)
    await vi.advanceTimersByTimeAsync(500)
    expect(free).toBe(true)
  })

  it('waits for what it is told to, and ends when there is no more need of it', async () => {
    const { handsOff, watchHands } = await import('../lib/hands-off')
    watchHands()
    let held = true, over = false, free = 0
    void handsOff({ wait: () => held }).then(() => { free++ })
    void handsOff({ wait: () => true, stop: () => over }).then(() => { free++ })
    await vi.advanceTimersByTimeAsync(5000)
    expect(free).toBe(0)
    held = false
    await vi.advanceTimersByTimeAsync(500)
    expect(free).toBe(1)
    over = true
    await vi.advanceTimersByTimeAsync(500)
    expect(free).toBe(2)
  })
})
