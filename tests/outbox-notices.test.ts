// An edit made offline can replace a newer one. What says so stands until the person closes it, and names the card.
import { describe, expect, it, vi } from 'vitest'
import { sayOutcome } from '../components/use-outbox'
import type { Mutation, PushResult } from '../lib/sync/engine'
import type { Person } from '../lib/types'

const change = (id: string) => ({ id: `m-${id}`, entity: 'person', op: 'update', key: `person:${id}`, payload: { id }, user: 'me', at: 0 }) as Mutation
const overwrote = (historyId: string) => ({ id: 'x', status: 'applied', historyId, overwrote: [{ field: 'note', theirs: 'theirs', by: 'Vera' }] }) as PushResult
const people = new Map([['a', { givenName: 'Anna', surname: 'Sample' }], ['b', { givenName: 'Boris', surname: 'Sample' }]]) as unknown as Map<string, Person>

describe('what the outbox says', () => {
  it('keeps the warning on screen, with the way back, and tells two cards apart', () => {
    const notify = vi.fn(), undoEntry = vi.fn(async () => true)
    for (const id of ['a', 'b']) sayOutcome(change(id), overwrote(`h-${id}`), { t: (k) => k, notify, undoEntry, person: (x) => people.get(x) })
    expect(notify.mock.calls.map(([text]) => text)).toEqual(['Vera changed this a moment earlier. Yours is kept. — Anna Sample', 'Vera changed this a moment earlier. Yours is kept. — Boris Sample'])
    for (const [, , how] of notify.mock.calls) expect(how).toEqual({ stay: true, variant: 'warning' })
    notify.mock.calls[0][1][0].run()
    expect(undoEntry).toHaveBeenCalledWith('h-a')
  })
  it('says nothing about a change that replaced nothing', () => {
    const notify = vi.fn()
    sayOutcome(change('a'), { id: 'x', status: 'applied', historyId: 'h' }, { t: (k) => k, notify, undoEntry: vi.fn(async () => true), person: () => undefined })
    expect(notify).not.toHaveBeenCalled()
  })
})
