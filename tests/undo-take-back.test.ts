// What a person sees when they take a change back, in every way they can (the keys, the notice, the History panel): the right
// entry, after what is unsaved has been saved, and a plain word and a way to go on when it cannot be done.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import type { HistoryEntry } from '@/lib/types'

const calls: string[] = []
const answers: Record<string, unknown> = {}
vi.mock('@/lib/client', async (original) => ({
  ...(await original<typeof import('@/lib/client')>()),
  settleWrites: vi.fn(async () => { calls.push('settle') }),
  api: vi.fn(async (path: string) => { calls.push(`api ${path}`); return answers[path] }),
  apiMade: vi.fn(async (path: string) => {
    calls.push(`undo ${path}`)
    const a = answers[path]
    if (a instanceof Error) throw a
    return { data: a ?? { ok: true }, historyId: 'made' }
  }),
}))
const { keysAreTheirs, takeBack, undoStep } = await import('@/components/undo-keys')
const { archiveTouched, recordView } = await import('@/lib/view-undo')

const failure = (status: number, message = 'x') => Object.assign(new Error(message), { status })
const entry = (id: string, extra: Partial<HistoryEntry> = {}) => ({ id, at: 0, actorName: '', userId: 'me', byAgent: false, summary: `S-${id}`, personIds: [], ...extra }) as HistoryEntry

const notes: { text: string; actions: { label: string; run: () => void }[]; how: unknown }[] = []
const env = () => ({
  me: { id: 'me' }, t: (k: string) => k, qc: { invalidateQueries: vi.fn(async () => {}) } as unknown as QueryClient,
  notify: (text: string, actions: { label: string; run: () => void }[] = [], how?: unknown) => { notes.push({ text, actions, how }) },
})
beforeEach(() => { calls.length = 0; notes.length = 0; for (const k of Object.keys(answers)) delete answers[k]; Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true }) })

describe('takeBack', () => {
  it('takes back the one entry and says which change it was', async () => {
    expect(await takeBack(env(), 'A', { summary: 'Added Anna' })).toBe(true)
    expect(calls).toEqual(['undo history/A/undo'])
    expect(notes.map((n) => n.text)).toEqual(['Undone: Added Anna'])
  })
  it('says Redone, not Undone, for a redo', async () => {
    await takeBack(env(), 'A', { redo: true, summary: 'Added Anna' })
    expect(notes[0].text).toBe('Redone: Added Anna')
  })
  it('a second press on the same notice while the first is on its way does nothing more', async () => {
    const e = env()
    const [one, two] = await Promise.all([takeBack(e, 'A'), takeBack(e, 'A')])
    expect([one, two].sort()).toEqual([false, true])
    expect(calls.filter((c) => c.startsWith('undo'))).toHaveLength(1)
    expect(notes).toHaveLength(1)
  })
  it('an entry already taken back (another window, a double press) is said so, not blamed on a newer edit', async () => {
    answers['history/A/undo'] = failure(409, 'already undone')
    answers['history?limit=100'] = [entry('A', { undoneAt: 5 })]
    expect(await takeBack(env(), 'A')).toBe(false)
    expect(notes.map((n) => n.text)).toEqual(['This change is already taken back'])
  })
  it('a change that was edited later is said to need the newer edit undone first', async () => {
    answers['history/A/undo'] = failure(409, 'changed later')
    answers['history?limit=100'] = [entry('A')]
    await takeBack(env(), 'A')
    expect(notes.map((n) => n.text)).toEqual(['This was changed later. Undo the newer edit first'])
  })
  it('a server error or no answer stays on the screen with Try again, and pressing it tries again', async () => {
    answers['history/A/undo'] = failure(503)
    const e = env()
    expect(await takeBack(e, 'A', { summary: 'S' })).toBe(false)
    expect(notes[0]).toMatchObject({ text: 'That did not work. Check the connection and try again.', how: { stay: true } })
    expect(notes[0].actions.map((a) => a.label)).toEqual(['Try again'])
    delete answers['history/A/undo']
    notes[0].actions[0].run()
    await vi.waitFor(() => expect(notes.at(-1)?.text).toBe('Undone: S'))
  })
  it('offline it says so before trying, and offers Try again', async () => {
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true })
    expect(await takeBack(env(), 'A')).toBe(false)
    expect(calls).toEqual([])
    expect(notes[0]).toMatchObject({ text: 'Undo needs a connection. Try again when you are back online.', how: { stay: true } })
    expect(notes[0].actions[0].label).toBe('Try again')
  })
})

describe('undoStep (Ctrl+Z and the History panel\'s Undo)', () => {
  it('saves what is still on its way before it reads the history, so the newest change is in the list', async () => {
    answers['history?limit=100'] = [entry('N'), entry('O')]
    await undoStep(env(), false)
    expect(calls).toEqual(['settle', 'api history?limit=100', 'undo history/N/undo'])
  })
  it('takes back the person\'s own change, not somebody else\'s newer one', async () => {
    answers['history?limit=100'] = [entry('theirs', { userId: 'other' }), entry('mine')]
    await undoStep(env(), false)
    expect(calls.at(-1)).toBe('undo history/mine/undo')
  })
  it('says there is nothing to undo or redo instead of staying silent', async () => {
    answers['history?limit=100'] = [entry('theirs', { userId: 'other' })]
    await undoStep(env(), false)
    await undoStep(env(), true)
    expect(notes.map((n) => n.text)).toEqual(['Nothing to undo', 'Nothing to redo'])
  })
  it('two presses at once are one undo, not two steps back', async () => {
    answers['history?limit=100'] = [entry('N'), entry('O')]
    const e = env()
    await Promise.all([undoStep(e, false), undoStep(e, false)])
    expect(calls.filter((c) => c.startsWith('undo'))).toEqual(['undo history/N/undo'])
  })
  it('a list that cannot be read says so and offers Try again', async () => {
    answers['history?limit=100'] = undefined
    const { api } = await import('@/lib/client')
    vi.mocked(api).mockRejectedValueOnce(failure(500))
    await undoStep(env(), false)
    expect(notes[0].actions[0].label).toBe('Try again')
  })
})

describe('how the chart looks (turned over, groups, a branch)', () => {
  beforeEach(() => archiveTouched())
  it('goes back first with Ctrl+Z, and comes again with Redo, without touching the archive', async () => {
    let turned = true
    recordView('Flip the chart', () => { turned = false }, () => { turned = true })
    await undoStep(env(), false)
    expect(turned).toBe(false)
    expect(notes.at(-1)?.text).toBe('Undone: Flip the chart')
    await undoStep(env(), true)
    expect(turned).toBe(true)
    expect(notes.at(-1)?.text).toBe('Redone: Flip the chart')
    expect(calls).toEqual([])
  })
  it('after a change to the archive the key goes on to the archive: a flip is never taken back instead of a real edit', async () => {
    let turned = true
    recordView('Flip the chart', () => { turned = false }, () => { turned = true })
    archiveTouched()
    answers['history?limit=100'] = [entry('N')]
    await undoStep(env(), false)
    expect(turned).toBe(true)
    expect(calls.at(-1)).toBe('undo history/N/undo')
  })
  it('a new change to the look leaves nothing to redo', async () => {
    recordView('a', () => {}, () => {})
    await undoStep(env(), false)
    recordView('b', () => {}, () => {})
    answers['history?limit=100'] = []
    await undoStep(env(), true)
    expect(notes.at(-1)?.text).toBe('Nothing to redo')
  })
})

type Fake = { tagName: string; isContentEditable?: boolean; closest?: (s: string) => unknown }
const el = (tagName: string, extra: Partial<Fake> = {}) => ({ tagName, isContentEditable: false, closest: () => null, ...extra }) as unknown as EventTarget
describe('whose the keys are', () => {
  it('the app\'s on the chart, on a button, in a list', () => {
    expect(keysAreTheirs(el('BODY'))).toBe(false)
    expect(keysAreTheirs(el('BUTTON'))).toBe(false)
    expect(keysAreTheirs(null)).toBe(false)
  })
  it('the editor\'s in a page, and a window\'s that is open over the chart', () => {
    expect(keysAreTheirs(el('DIV', { isContentEditable: true }))).toBe(true)
    expect(keysAreTheirs(el('DIV', { closest: (s) => (/bn-editor/.test(s) ? {} : null) }))).toBe(true)
    expect(keysAreTheirs(el('BUTTON', { closest: (s) => (/role=dialog/.test(s) ? {} : null) }))).toBe(true)
  })
  it('a field they only stepped into is not holding the key back: nothing typed there for the browser to undo', () => {
    expect(keysAreTheirs(el('TEXTAREA'))).toBe(false)
    expect(keysAreTheirs(el('INPUT'))).toBe(false)
  })
})
