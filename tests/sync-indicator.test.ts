import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createIndicator, firstView, needsAction, SAVED_HOLD, SAVING_DELAY, type IndicatorView } from '../lib/sync/indicator'

// What the save indicator shows, and for how long: a quick save has no spinner, "saved" is held and then rests, trouble wins.
describe('save indicator timing', () => {
  let seen: IndicatorView[]
  const make = () => { seen = []; return createIndicator((v) => seen.push(v)) }
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('rests at first and says nothing', () => {
    const c = make(); c.update('idle')
    expect(c.view).toBe('resting')
    expect(seen).toEqual([])
  })

  it('shows no spinner for a save that ends within the flicker guard, only the check', () => {
    const c = make(); c.update('idle'); c.update('saving')
    vi.advanceTimersByTime(SAVING_DELAY - 1)
    expect(c.view).toBe('resting')
    c.update('idle')
    expect(c.view).toBe('saved')
    expect(seen).toEqual(['saved'])
  })

  it('shows the spinner when a save lasts longer than the guard, then saved, held, then rests', () => {
    const c = make(); c.update('idle'); c.update('saving')
    vi.advanceTimersByTime(SAVING_DELAY)
    expect(c.view).toBe('saving')
    c.update('idle')
    expect(c.view).toBe('saved')
    vi.advanceTimersByTime(SAVED_HOLD - 1)
    expect(c.view).toBe('saved')
    vi.advanceTimersByTime(1)
    expect(c.view).toBe('resting')
    expect(seen).toEqual(['saving', 'saved', 'resting'])
  })

  it('a new save interrupts the held check at once, and the old hold does not bring a rest back', () => {
    const c = make(); c.update('idle'); c.update('saving'); c.update('idle')
    vi.advanceTimersByTime(1000)
    c.update('saving')
    expect(c.view).toBe('saving')
    vi.advanceTimersByTime(SAVED_HOLD * 2)
    expect(c.view).toBe('saving')
    c.update('idle')
    expect(c.view).toBe('saved')
  })

  it('offline, trouble and the rest replace everything and cancel the timers', () => {
    const c = make(); c.update('idle'); c.update('saving')
    c.update('offline')
    expect(c.view).toBe('offline')
    vi.advanceTimersByTime(SAVING_DELAY * 3)
    expect(c.view).toBe('offline')
    c.update('error')
    expect(c.view).toBe('error')
    c.update('idle')
    expect(c.view).toBe('saved')
    c.update('conflict')
    vi.advanceTimersByTime(SAVED_HOLD * 2)
    expect(c.view).toBe('conflict')
  })

  it('coming back online with everything sent is told as saved', () => {
    const c = make(); c.update('idle'); c.update('offline'); c.update('saving'); c.update('idle')
    expect(c.view).toBe('saved')
  })

  it('a notice that is on show gives way to a new save without waiting', () => {
    const c = make(); c.update('idle'); c.update('offline'); c.update('saving')
    expect(c.view).toBe('saving')
  })

  it('the first paint of a page that opens with trouble shows it', () => {
    expect(firstView('stalled')).toBe('stalled')
    expect(firstView('saving')).toBe('resting')
    expect(firstView('idle')).toBe('resting')
    expect(firstView('restarting')).toBe('restarting')
  })

  it('only states with something to do are buttons', () => {
    const views: IndicatorView[] = ['resting', 'saving', 'saved', 'offline', 'retrying', 'restarting', 'paused', 'stalled', 'error', 'conflict', 'auth']
    expect(views.filter(needsAction)).toEqual(['stalled', 'error', 'conflict', 'auth'])
  })

  it('dispose stops the timers', () => {
    const c = make(); c.update('idle'); c.update('saving')
    c.dispose()
    vi.advanceTimersByTime(SAVING_DELAY * 2)
    expect(seen).toEqual([])
  })
})
