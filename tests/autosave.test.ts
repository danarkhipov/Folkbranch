import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearDraft, draftsLeft, forgetMemoryDrafts, hashText, loadDraft, purgeStaleDrafts, saveDraft, DRAFT_MAX_AGE_MS } from '../lib/autosave'

const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), key: (i: number) => [...data.keys()][i] ?? null, get length() { return data.size } } as unknown as Storage
}
beforeEach(() => forgetMemoryDrafts())
afterEach(() => forgetMemoryDrafts())

describe('the local draft', () => {
  it('is kept with a time, and read back', () => {
    const store = memory()
    saveDraft('p', { title: 'T', content: [1], base: 5, user: 'a' }, store)
    expect(loadDraft('p', 'a', store)).toMatchObject({ title: 'T', content: [1], base: 5, user: 'a' })
    expect(loadDraft('p', 'a', store)?.at).toBeGreaterThan(0)
    clearDraft('p', store)
    expect(loadDraft('p', 'a', store)).toBeNull()
  })
  it('a browser store that refuses to write only moves the draft to memory, and never throws', () => {
    const store = memory()
    store.setItem = () => { throw new Error('quota') }
    expect(() => saveDraft('p', { title: 'T', content: 'x', base: 1 }, store)).not.toThrow()
    expect(loadDraft('p', undefined, store)?.content).toBe('x')
    clearDraft('p', store)
    expect(loadDraft('p', undefined, store)).toBeNull()
  })
  it('a store that throws on reading is no draft, not a crash', () => {
    const store = memory()
    store.getItem = () => { throw new Error('denied') }
    expect(loadDraft('nothing-here', undefined, store)).toBeNull()
  })
  it('drops drafts older than 30 days, keeps newer ones, and dates those from older versions from now', () => {
    const store = memory()
    const now = 1_700_000_000_000
    store.setItem('page-draft:old', JSON.stringify({ title: '', content: [], base: 1, at: now - DRAFT_MAX_AGE_MS - 1 }))
    store.setItem('page-draft:new', JSON.stringify({ title: '', content: [], base: 1, at: now - 1000 }))
    store.setItem('page-draft:legacy', JSON.stringify({ title: '', content: [], base: 1 }))
    store.setItem('page-draft:broken', '{not json')
    purgeStaleDrafts(now, store)
    expect(draftsLeft(store).sort()).toEqual(['page-draft:legacy', 'page-draft:new'])
    expect(JSON.parse(store.getItem('page-draft:legacy')!).at).toBe(now)
  })
  it('a fingerprint tells a saved text from another, including in other scripts', () => {
    expect(hashText('Жизнь')).toBe(hashText('Жизнь'))
    expect(hashText('Жизнь')).not.toBe(hashText('Жизнь!'))
    expect(hashText('')).not.toBe(hashText(' '))
  })
})

describe('a shared computer', () => {
  it('offers kept text only to the account that typed it', () => {
    const store = memory()
    store.setItem('page-draft:p', JSON.stringify({ title: 'T', content: 'секрет', base: 1, user: 'anna' }))
    expect(loadDraft('p', 'anna', store)?.content).toBe('секрет')
    expect(loadDraft('p', 'petr', store)).toBeNull()
  })
  it('still offers text kept before drafts named their author, after an update', () => {
    const store = memory()
    store.setItem('page-draft:p', JSON.stringify({ title: 'T', content: 'старое', base: 1 }))
    expect(loadDraft('p', 'anna', store)?.content).toBe('старое')
  })
  it('names every page with text left, for signing out', () => {
    const store = memory()
    store.setItem('page-draft:a', '{}'); store.setItem('bars-hidden', '1'); store.setItem('page-draft:b', '{}')
    expect(draftsLeft(store)).toEqual(['page-draft:a', 'page-draft:b'])
  })
})
