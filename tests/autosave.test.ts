import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as autosave from '../lib/autosave'
import { onStorageRefused } from '../lib/util/stored'
import { clearDraft, draftsLeft, forgetMemoryDrafts, hashText, loadDraft, saveDraft, unkeptDrafts } from '../lib/autosave'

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
    clearDraft('p', 'a', store)
    expect(loadDraft('p', 'a', store)).toBeNull()
  })
  it('a browser store that refuses to write only moves the draft to memory, and never throws', () => {
    const store = memory()
    store.setItem = () => { throw new Error('quota') }
    expect(() => saveDraft('p', { title: 'T', content: 'x', base: 1 }, store)).not.toThrow()
    expect(loadDraft('p', undefined, store)?.content).toBe('x')
    clearDraft('p', undefined, store)
    expect(loadDraft('p', undefined, store)).toBeNull()
  })
  it('a store that throws on reading is no draft, not a crash', () => {
    const store = memory()
    store.getItem = () => { throw new Error('denied') }
    expect(loadDraft('nothing-here', undefined, store)).toBeNull()
  })
  it('keeps a draft however old: text that never reached the server is not dropped by opening pages', () => {
    const store = memory()
    const now = 1_700_000_000_000
    store.setItem('page-draft:old', JSON.stringify({ title: '', content: ['typed long ago'], base: 1, at: now - 400 * 24 * 3600 * 1000 }))
    // What the editor did on opening until 1.13; nothing of the kind is left to call.
    ;(autosave as { purgeStaleDrafts?: (now: number, store: unknown) => void }).purgeStaleDrafts?.(now, store)
    expect(loadDraft('old', undefined, store)?.content).toEqual(['typed long ago'])
  })
  it('says once that the browser refused to keep a draft, which then lives in this tab', () => {
    const store = memory()
    store.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
    let said = 0
    const stop = onStorageRefused(() => said++)
    saveDraft('full', { title: '', content: ['a'], base: 1 }, store)
    saveDraft('full', { title: '', content: ['ab'], base: 1 }, store)
    stop()
    expect(said).toBe(1)
    expect(loadDraft('full', undefined, store)?.content).toEqual(['ab'])
  })
  it('the newest words are offered when the browser kept only older ones, and the older ones stay on the device until then', () => {
    const store = memory()
    saveDraft('p', { title: '', content: 'kept', base: 1, at: 1000 }, store)
    const set = store.setItem
    store.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
    saveDraft('p', { title: '', content: 'kept and more', base: 1, at: 2000 }, store)
    expect(loadDraft('p', undefined, store)?.content).toBe('kept and more')
    expect(unkeptDrafts(store)).toBe(1)
    store.setItem = set
    // The same for a text past what is mirrored: a crash now costs the last words, not all of them.
    const long = 'ж'.repeat(2_600_000)
    saveDraft('p', { title: '', content: long, base: 1, at: 3000 }, store)
    expect(loadDraft('p', undefined, store)?.content).toBe(long)
    expect(unkeptDrafts(store)).toBe(1)
    forgetMemoryDrafts()
    expect(loadDraft('p', undefined, store)?.content).toBe('kept')
    expect(unkeptDrafts(store)).toBe(0)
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
  /** A browser with room for so many characters in all, as localStorage has. */
  const small = (room: number) => {
    const store = memory(), set = store.setItem
    store.setItem = (k: string, v: string) => {
      let used = 0
      for (let i = 0; i < store.length; i++) { const other = store.key(i)!; if (other !== k) used += other.length + store.getItem(other)!.length }
      if (used + k.length + v.length > room) throw new DOMException('full', 'QuotaExceededError')
      set(k, v)
    }
    return store
  }
  it('with no room to spare, the short text of one never takes the place of the long one of another, and saving it removes only its own', () => {
    const store = small(1500), long = 'ж'.repeat(1000)
    saveDraft('p', { title: '', content: long, base: 1, user: 'anna' }, store)
    autosave.setAsideDrafts('anna', store)
    forgetMemoryDrafts()
    saveDraft('p', { title: '', content: 'пётр', base: 1, user: 'petr' }, store)
    forgetMemoryDrafts()
    expect(loadDraft('p', 'anna', store)?.content).toBe(long)
    expect(loadDraft('p', 'petr', store)?.content).toBe('пётр')
    expect([autosave.ownDrafts('anna', store), autosave.ownDrafts('petr', store)]).toEqual([1, 1])
    clearDraft('p', 'petr', store)
    expect(loadDraft('p', 'petr', store)).toBeNull()
    expect(loadDraft('p', 'anna', store)?.content).toBe(long)
    clearDraft('p', 'anna', store)
    expect(store.length).toBe(0)
  })
  it('a text kept at a sign-out is offered also when there is no room to put it back in the page\'s place', () => {
    const store = small(1500), long = 'ж'.repeat(1000)
    saveDraft('p', { title: '', content: long, base: 1, user: 'anna' }, small(9000))
    store.setItem('kept-draft:anna:p', JSON.stringify({ title: '', content: long, base: 1, user: 'anna', at: 5 }))
    forgetMemoryDrafts()
    expect(loadDraft('p', 'anna', store)?.content).toBe(long)
    clearDraft('p', 'anna', store)
    expect(store.length).toBe(0)
  })
  it('a sign-out does not put one text over another that waits from an earlier one', () => {
    const store = memory()
    store.setItem('kept-draft:anna:p', JSON.stringify({ title: '', content: 'первый', base: 1, user: 'anna', at: 5 }))
    store.setItem('page-draft:p', JSON.stringify({ title: '', content: 'второй', base: 1, user: 'anna', at: 6 }))
    autosave.setAsideDrafts('anna', store)
    expect(loadDraft('p', 'anna', store)?.content).toBe('второй')
    clearDraft('p', 'anna', store)
    expect(loadDraft('p', 'anna', store)?.content).toBe('первый')
  })
  it('many turns of two accounts in a browser that is nearly full lose no word that was said to be kept', () => {
    for (let seed = 1; seed <= 300; seed++) {
      let a = seed
      const random = (n: number) => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a % n }
      const store = small(900 + random(900)), last = new Map<string, string>()
      for (let i = 0; i < 25; i++) {
        const user = ['anna', 'petr'][random(2)], id = ['p', 'q'][random(2)], key = `${user} ${id}`
        const how = random(6)
        if (how < 3) {
          const text = `${key} ${i} ${'ж'.repeat(random(700))}`
          saveDraft(id, { title: '', content: text, base: 1, user, at: i + 1 }, store)
          if (!unkeptDrafts(store)) last.set(key, text)
        } else if (how === 3) { autosave.setAsideDrafts(user, store) } else if (how === 4) {
          const offered = loadDraft(id, user, store)?.content
          clearDraft(id, user, store)
          if (offered === last.get(key)) last.delete(key)
        }
        // Every action may be the last of its tab.
        forgetMemoryDrafts()
        for (const [k, text] of last) { const [who, page] = k.split(' '); expect(loadDraft(page, who, store)?.content, `seed ${seed}, step ${i}`).toBe(text) }
      }
    }
  })
  it('names every page with text left, for signing out', () => {
    const store = memory()
    store.setItem('page-draft:a', '{}'); store.setItem('bars-hidden', '1'); store.setItem('page-draft:b', '{}')
    expect(draftsLeft(store)).toEqual(['page-draft:a', 'page-draft:b'])
  })
})
