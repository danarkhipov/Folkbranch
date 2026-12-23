// A window's data is asked for ahead, and again after a change marks it old while the window is closed.
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { warmData } from '../components/warm-windows'

let page: EventTarget

beforeEach(() => {
  vi.useFakeTimers()
  page = Object.assign(new EventTarget(), { innerHeight: 700 })
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('window', page)
  vi.stubGlobal('document', { images: [], fonts: undefined })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('warmData', () => {
  it('fetches ahead, fetches again after a change, and stops when told', async () => {
    const queries = new QueryClient()
    const queryFn = vi.fn(async () => ['row'])
    const stop = warmData(queries, [{ queryKey: ['history'], queryFn }])
    await vi.advanceTimersByTimeAsync(5000)
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(queries.getQueryData(['history'])).toEqual(['row'])

    await queries.invalidateQueries({ queryKey: ['history'] })
    await queries.invalidateQueries({ queryKey: ['history'] })
    await vi.advanceTimersByTimeAsync(5000)
    expect(queryFn).toHaveBeenCalledTimes(2)

    stop()
    await queries.invalidateQueries({ queryKey: ['history'] })
    await vi.advanceTimersByTimeAsync(5000)
    expect(queryFn).toHaveBeenCalledTimes(2)
  })

  it('without a connection lets go of what no window has shown, and asks again when it is back', async () => {
    const queries = new QueryClient()
    const stop = warmData(queries, ['history', 'gaps'].map((key) => ({ queryKey: [key], queryFn: async () => key })))
    await vi.advanceTimersByTimeAsync(5000)
    new QueryObserver(queries, { queryKey: ['history'], enabled: false }).subscribe(() => {})()

    page.dispatchEvent(new Event('offline'))
    expect(queries.getQueryData(['history'])).toBe('history')
    expect(queries.getQueryData(['gaps'])).toBeUndefined()

    page.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(5000)
    expect(queries.getQueryData(['gaps'])).toBe('gaps')
    stop()
  })
})
