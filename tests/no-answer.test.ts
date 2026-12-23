// A list is empty only when something said so: while it is asked for, or cannot be, it is not.
import { describe, expect, it } from 'vitest'
import { unanswered } from '../components/ui/no-answer'
import { activateApiTransport } from '../lib/api-transport'

const failed = (status?: number) => ({ data: undefined, isError: true, error: Object.assign(new Error('x'), status ? { status } : {}) })

describe('whether a list has its answer', () => {
  it('has none while it is asked for, paused without a connection, or lost on the way', () => {
    expect(unanswered({ data: undefined, isError: false })).toBe(true)
    expect(unanswered(failed())).toBe(true)
    expect(unanswered(failed(500))).toBe(true)
    expect(unanswered(failed(503))).toBe(true)
  })
  it('has one when something came, even nothing, or the answer was a refusal', () => {
    expect(unanswered({ data: [], isError: false })).toBe(false)
    expect(unanswered({ data: [1], isError: true })).toBe(false)
    expect(unanswered(failed(403))).toBe(false)
    expect(unanswered(failed(404))).toBe(false)
  })
  it('counts an error of the browser demo as empty: a list it does not keep', () => {
    const stop = activateApiTransport(async () => null)
    try { expect(unanswered(failed())).toBe(false) } finally { stop() }
  })
})
