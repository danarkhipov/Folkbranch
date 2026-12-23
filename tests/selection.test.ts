import { afterEach, describe, expect, it, vi } from 'vitest'
import { selectedId, selectPerson, subscribeSelection } from '@/lib/selection'

afterEach(() => selectPerson(null))

describe('the selection store', () => {
  it('holds who is selected and says so to everyone listening, in the same task', () => {
    const heard = vi.fn()
    const off = subscribeSelection(heard)
    selectPerson('p1')
    expect(selectedId()).toBe('p1')
    expect(heard).toHaveBeenCalledTimes(1)
    selectPerson('p2')
    expect(selectedId()).toBe('p2')
    expect(heard).toHaveBeenCalledTimes(2)
    off()
  })

  it('says nothing when the same person is selected again', () => {
    selectPerson('p1')
    const heard = vi.fn()
    const off = subscribeSelection(heard)
    selectPerson('p1')
    expect(heard).not.toHaveBeenCalled()
    off()
  })

  it('lets go of someone who stops listening, and clears with null', () => {
    const heard = vi.fn()
    const off = subscribeSelection(heard)
    off()
    selectPerson('p1')
    expect(heard).not.toHaveBeenCalled()
    selectPerson(null)
    expect(selectedId()).toBeNull()
  })

  it('survives a listener that stops listening while it is being told', () => {
    const second = vi.fn()
    const offSecond = subscribeSelection(second)
    const offFirst = subscribeSelection(() => { offFirst(); offSecond() })
    expect(() => selectPerson('p3')).not.toThrow()
  })
})
