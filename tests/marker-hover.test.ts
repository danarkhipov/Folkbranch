import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_MS, CLOSE_DELAY, createMarkerHover, NEAR_DELAY, OPEN_DELAY, SWITCH_DELAY, WARM_MS, type HoverState, type MarkerHover } from '@/lib/marker-hover'

const A = { kind: 'pill', pill: 'a' } as const
const B = { kind: 'pill', pill: 'b' } as const
const LIST = { kind: 'list' } as const
const AWAY = { kind: 'away' } as const
const NEAR = { kind: 'near' } as const

let m: MarkerHover
let seen: HoverState[]
beforeEach(() => { vi.useFakeTimers(); seen = []; m = createMarkerHover((s) => seen.push(s)) })
afterEach(() => { m.dispose(); vi.useRealTimers() })
const kind = () => m.state().kind
const at = (ms: number) => vi.advanceTimersByTime(ms)

describe('hover opening', () => {
  it('opens after the delay, not before', () => {
    m.pointer(A)
    expect(m.state()).toEqual({ kind: 'pending-open', pill: 'a' })
    at(OPEN_DELAY - 1); expect(kind()).toBe('pending-open')
    at(1); expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'hover' })
  })
  it('is a real pause: 450 ms, and 150 ms to move a list to a neighbour', () => { expect(OPEN_DELAY).toBe(450); expect(SWITCH_DELAY).toBe(150) })
  it('repeated moves on the same badge do not restart the wait', () => {
    m.pointer(A); at(OPEN_DELAY - 60); m.pointer(A); at(60)
    expect(kind()).toBe('open')
  })
  // The pointer came to the badge first, then a person opened something else (Enter on a line): the wait must not close it.
  it('opens nothing when something else was opened while it waited', () => {
    let free = true
    const own = createMarkerHover((s) => seen.push(s), () => free)
    own.pointer(A); at(OPEN_DELAY - 100); free = false; at(100)
    expect(own.state()).toEqual({ kind: 'idle' })
    // Once that is gone, the badge answers again.
    free = true; own.pointer(A); at(OPEN_DELAY)
    expect(own.state()).toEqual({ kind: 'open', pill: 'a', source: 'hover' })
    own.dispose()
  })
  it('a pass over the badge cancels the wait', () => {
    m.pointer(A); at(50); m.pointer(AWAY)
    expect(kind()).toBe('idle')
    at(500); expect(kind()).toBe('idle')
  })
  it('crossing from one badge to another while waiting waits for the second', () => {
    m.pointer(A); at(60); m.pointer(B)
    at(OPEN_DELAY - 60); expect(m.state()).toEqual({ kind: 'pending-open', pill: 'b' })
    at(OPEN_DELAY); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'hover' })
  })
  it('touch never takes the hover way', () => {
    m.pointer(A, 'touch'); at(1000)
    expect(kind()).toBe('idle')
    m.tap('a'); m.pointer(AWAY, 'touch'); expect(kind()).toBe('open')
  })
  it('a pen hovers like a mouse', () => { m.pointer(A, 'pen'); at(OPEN_DELAY); expect(kind()).toBe('open') })
})

describe('a sweeping pointer', () => {
  const P = (x: number, t: number) => ({ x, y: 100, t })
  it('moving fast over a badge never opens it, however long the sweep lasts', () => {
    let t = 0
    for (let i = 0; i < 100; i++) { m.pointer(A, 'mouse', P(i * 20, t)); t += 20; at(20) } // 1 px/ms
    expect(m.state().kind).not.toBe('open')
    m.pointer(AWAY, 'mouse', P(2000, t)); expect(kind()).toBe('idle')
  })
  it('a sweep slowing down to rest opens after the pause, counted from the last fast move', () => {
    let t = 0
    for (let i = 0; i < 10; i++) { m.pointer(A, 'mouse', P(i * 20, t)); t += 20; at(20) }
    m.pointer(A, 'mouse', P(190, t)); at(OPEN_DELAY - 1); expect(kind()).toBe('pending-open')
    at(1); expect(kind()).toBe('open')
  })
  it('slow moves (0.1 px/ms) on the badge do not restart the wait', () => {
    let t = 0
    m.pointer(A, 'mouse', P(0, t))
    for (let i = 1; i <= 9; i++) { t += 50; at(50); m.pointer(A, 'mouse', P(i * 5, t)) }
    at(OPEN_DELAY); expect(kind()).toBe('open')
  })
  it('a fast move while a neighbour is waited for restarts the switch wait', () => {
    m.pointer(A); at(OPEN_DELAY)
    m.pointer(B, 'mouse', P(0, 0)); at(SWITCH_DELAY - 30); m.pointer(B, 'mouse', P(0, SWITCH_DELAY - 30)); at(20); m.pointer(B, 'mouse', P(100, SWITCH_DELAY - 10))
    at(SWITCH_DELAY - 1); expect(m.state()).toMatchObject({ pill: 'a' })
    at(1); expect(m.state()).toMatchObject({ pill: 'b' })
  })
})

describe('hover closing', () => {
  beforeEach(() => { m.pointer(A); at(OPEN_DELAY) })
  it('the list goes after the delay once the pointer is away, and not before', () => {
    m.pointer(AWAY)
    expect(m.state()).toEqual({ kind: 'pending-close', pill: 'a' })
    at(CLOSE_DELAY - 1); expect(kind()).toBe('pending-close')
    at(1); expect(kind()).toBe('idle')
  })
  it('the delay is at most 150 ms', () => expect(CLOSE_DELAY).toBeLessThanOrEqual(150))
  it('the pointer in the list keeps it', () => {
    m.pointer(LIST); at(1000); expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'hover' })
  })
  it('the pointer coming back in time keeps it, and the old timer does not close it later', () => {
    m.pointer(AWAY); at(CLOSE_DELAY - 20); m.pointer(LIST); at(500)
    expect(kind()).toBe('open')
  })
  it('back on the same badge cancels the close too', () => {
    m.pointer(AWAY); at(50); m.pointer(A); at(500)
    expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'hover' })
  })
  it('another badge takes over after the quick switch delay, not the full one', () => {
    m.pointer(B)
    expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'hover' })
    at(SWITCH_DELAY - 1); expect(m.state()).toMatchObject({ pill: 'a' })
    at(1); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'hover' })
    at(1000); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'hover' })
  })
  it('passing over a neighbour and leaving before the switch delay keeps the list on the first', () => {
    m.pointer(B); at(SWITCH_DELAY - 50); m.pointer(AWAY); at(CLOSE_DELAY)
    expect(kind()).toBe('idle')
    m.pointer(A); at(OPEN_DELAY); m.pointer(B); at(50); m.pointer(LIST); at(1000)
    expect(m.state()).toMatchObject({ kind: 'open', pill: 'a' })
  })
  it('from a closing list, another badge opens after the switch delay', () => {
    m.pointer(AWAY); at(30); m.pointer(B)
    at(SWITCH_DELAY - 1); expect(m.state()).toMatchObject({ kind: 'pending-open', pill: 'b' })
    at(1); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'hover' })
  })
  it('the list of the first badge going does not take the second one with it', () => {
    m.pointer(AWAY); at(100); m.pointer(B); at(SWITCH_DELAY)
    expect(m.state()).toMatchObject({ kind: 'open', pill: 'b' })
  })
  it('a list that has just gone: the next badge still opens as quickly as a switch, a later one does not', () => {
    m.pointer(AWAY); at(CLOSE_DELAY + 100); expect(kind()).toBe('idle')
    m.pointer(B); at(SWITCH_DELAY); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'hover' })
    m.pointer(AWAY); at(CLOSE_DELAY + WARM_MS); m.pointer(A); at(OPEN_DELAY - 1); expect(kind()).toBe('pending-open')
  })
  it('leaving, then going away for good, closes once', () => {
    m.pointer(AWAY); m.pointer(AWAY); at(CLOSE_DELAY)
    expect(kind()).toBe('idle')
    expect(seen.filter((s) => s.kind === 'idle')).toHaveLength(1)
  })
})

describe('overshooting the list', () => {
  beforeEach(() => { m.pointer(A); at(OPEN_DELAY) })
  it('a few pixels past the list gives time to come back', () => {
    m.pointer(NEAR); at(CLOSE_DELAY + 100); expect(kind()).toBe('pending-close')
    m.pointer(LIST); at(1000); expect(m.state()).toMatchObject({ kind: 'open', pill: 'a' })
  })
  it('but not for ever', () => { m.pointer(NEAR); m.pointer(NEAR); at(NEAR_DELAY); expect(kind()).toBe('idle') })
  it('going on away shortens the wait to the normal one', () => {
    m.pointer(NEAR); at(100); m.pointer(AWAY); at(CLOSE_DELAY); expect(kind()).toBe('idle')
  })
  it('away first, then near, does not stretch it', () => { m.pointer(AWAY); m.pointer(NEAR); at(CLOSE_DELAY); expect(kind()).toBe('idle') })
  it('near with nothing open does nothing', () => { m.pointer(AWAY); at(CLOSE_DELAY); m.pointer(NEAR); expect(kind()).toBe('idle'); expect(vi.getTimerCount()).toBe(0) })
})

describe('tap and keyboard', () => {
  it('a tap opens and the pointer going away does not close it', () => {
    m.tap('a'); m.pointer(AWAY); at(5000)
    expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'tap' })
  })
  it('a tap upgrades a hover list in place', () => {
    m.pointer(A); at(OPEN_DELAY); m.tap('a'); m.pointer(AWAY); at(5000)
    expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'tap' })
  })
  it('a tap cancels the wait to open and the wait to close', () => {
    m.pointer(A); m.tap('a'); at(OPEN_DELAY * 3); expect(m.state()).toMatchObject({ source: 'tap' })
    m.close(); m.pointer(B); at(10); m.tap('b'); m.pointer(AWAY); at(500)
    expect(m.state()).toMatchObject({ pill: 'b', source: 'tap' })
  })
  it('hovering another badge leaves a tapped list alone', () => {
    m.tap('a'); m.pointer(B); at(1000)
    expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'tap' })
  })
  it('a mouse click opens at once and then follows the mouse: another badge takes over, leaving closes', () => {
    m.tap('a', true); expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'hover' })
    m.pointer(B); at(SWITCH_DELAY); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'hover' })
    m.tap('b', true); m.pointer(LIST); at(1000); expect(m.state()).toMatchObject({ kind: 'open', pill: 'b' })
    m.pointer(AWAY); at(CLOSE_DELAY); expect(kind()).toBe('idle')
  })
  it('a mouse click on a list the keyboard opened hands it to the mouse', () => {
    m.key('a'); m.tap('a', true); m.pointer(AWAY); at(CLOSE_DELAY); expect(kind()).toBe('idle')
  })
  it('a tap on another badge moves it', () => {
    m.tap('a'); m.tap('b'); expect(m.state()).toEqual({ kind: 'open', pill: 'b', source: 'tap' })
  })
  it('the keyboard opens, and the mouse passing by does not close it', () => {
    m.key('a'); m.pointer(B); at(500); m.pointer(AWAY); at(500)
    expect(m.state()).toEqual({ kind: 'open', pill: 'a', source: 'keyboard' })
  })
  it('the focus leaving the badge closes a keyboard list, and only its own', () => {
    m.key('a'); m.blur('b'); expect(kind()).toBe('open')
    m.blur('a'); expect(kind()).toBe('idle')
    m.tap('a'); m.blur('a'); expect(kind()).toBe('open')
  })
  it('close() closes whatever source', () => {
    m.tap('a'); m.close(); expect(kind()).toBe('idle')
    m.key('a'); m.close(); expect(kind()).toBe('idle')
  })
  it('Escape with the focus back on the badge does not reopen it, until it has been left', () => {
    m.key('a'); m.close({ refocus: true }); m.key('a')
    expect(kind()).toBe('idle')
    m.blur('a'); m.key('a'); expect(kind()).toBe('open')
  })
})

describe('the same badge after a close', () => {
  it('a mouse resting on it does not reopen it at once', () => {
    m.tap('a'); m.pointer(A); m.close(); m.pointer(A); at(OPEN_DELAY * 3)
    expect(kind()).toBe('idle')
  })
  it('it opens again as soon as the pointer has been anywhere else', () => {
    m.tap('a'); m.close(); m.pointer(A); m.pointer(AWAY); m.pointer(A); at(OPEN_DELAY)
    expect(kind()).toBe('open')
  })
  it('it cannot stick: after a short time a move on the badge opens it', () => {
    m.tap('a'); m.close(); at(BLOCK_MS + 1); m.pointer(A); at(OPEN_DELAY)
    expect(kind()).toBe('open')
  })
  it('another badge is not held back by it', () => {
    m.tap('a'); m.close(); m.pointer(B); at(OPEN_DELAY)
    expect(m.state()).toMatchObject({ kind: 'open', pill: 'b' })
  })
  it('a quiet period holds every badge back, then lets go', () => {
    m.tap('a'); m.close({ quiet: 700 }); m.pointer(B); at(OPEN_DELAY * 2)
    expect(kind()).toBe('idle')
    at(700); m.pointer(B); at(OPEN_DELAY); expect(m.state()).toMatchObject({ kind: 'open', pill: 'b' })
  })
  it('a hover list that went by itself leaves nothing behind', () => {
    m.pointer(A); at(OPEN_DELAY); m.pointer(AWAY); at(CLOSE_DELAY); m.pointer(A); at(OPEN_DELAY)
    expect(kind()).toBe('open')
  })
})

describe('rapid sequences', () => {
  it('in and out of a badge, 200 times, always ends where the last move says', () => {
    for (let i = 0; i < 200; i++) {
      m.pointer(A); at(OPEN_DELAY + 1)
      expect(kind()).toBe('open')
      m.pointer(AWAY); at(i % 2 ? 10 : CLOSE_DELAY + 1)
    }
    m.pointer(AWAY); at(CLOSE_DELAY + 1)
    expect(kind()).toBe('idle')
  })
  it('a hundred moves between two badges end open on the last one, with no timer left behind', () => {
    for (let i = 0; i < 100; i++) { m.pointer(i % 2 ? A : B); at(i % 5 * 20) }
    m.pointer(B); at(OPEN_DELAY)
    expect(m.state()).toMatchObject({ kind: 'open', pill: 'b' })
    at(10_000); expect(m.state()).toMatchObject({ kind: 'open', pill: 'b' })
  })
  it('a seeded random walk never leaves a list open with the pointer away, nor one closed with it resting', () => {
    let seed = 7
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
    const zones = [A, B, LIST, AWAY]
    for (let i = 0; i < 2000; i++) {
      const z = zones[Math.floor(rnd() * 4)]
      m.pointer(z)
      at(Math.floor(rnd() * 90))
    }
    m.pointer(AWAY); at(CLOSE_DELAY)
    expect(kind()).toBe('idle')
    m.pointer(A); at(OPEN_DELAY)
    expect(m.state()).toMatchObject({ kind: 'open', pill: 'a' })
  })
  it('dispose leaves no timers', () => { m.pointer(A); m.dispose(); expect(vi.getTimerCount()).toBe(0) })
})
