// Text typed into a page edited alone (the save queue, not the shared document) when that page is no longer in the archive:
// its draft goes to Settings, Recovery, under the rules of the shared pages (tests/sync-doc-restore.test.ts): written there
// first, taken from the drafts after, once; and nothing else a server may answer moves it.
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pageFromKept } from '../lib/sync/kept-page'
import { browserStorage } from './support/shared-pages'

type Answer = number | 'down'
let storage: ReturnType<typeof browserStorage>
let pages: Map<string, number>
/** Instead of the server's own answer: to everything, or to writes alone. */
let trouble: Answer | undefined, writes: Answer | undefined, config: Response | undefined
let asked: string[]
let user = '', n = 0
const put = IDBObjectStore.prototype.put
const para = (text: string) => [{ type: 'paragraph', content: [{ type: 'text', text, styles: { bold: true } }] }]

async function visit() {
  vi.resetModules()
  const { startSync, sync } = await import('../lib/sync')
  const autosave = await import('../lib/autosave')
  const { createSaveQueue, onDetachedTrouble } = await import('../lib/save-queue')
  const { keepGoneDrafts } = await import('../lib/sync/gone-drafts')
  const told = vi.fn(), trouble = vi.fn()
  sync.onRestored(told)
  onDetachedTrouble(trouble)
  startSync(user)
  return {
    ...autosave, told, trouble, keepGoneDrafts: () => keepGoneDrafts(user),
    kept: async () => (await sync.recovery()).map((e) => (e.value as { reason: string; value: { pageId: string; title: string; text: string; content: unknown; personId?: string } })),
    /** The page open in the editor: `type` as a person would, the save goes as the editor's own. */
    open(id: string) {
      let text: unknown = para('Как было.')
      const q = createSaveQueue({ id, user, base: 1, personId: 'person-1', read: () => ({ title: 'Жизнь', content: text }), onState: () => {}, delay: 5, store: storage,
        send: async () => { const r = await fetch(`/api/v1/pages/${id}`, { method: 'PATCH', body: '{}' }); if (!r.ok) throw Object.assign(new Error('no'), { status: r.status }); return 2 } })
      return { q, type: (t: string) => { text = para(t); q.change() } }
    },
  }
}
const drafts = () => Object.keys(storage).filter((k) => /draft/.test(k))
const later = (ms: number) => new Promise((r) => setTimeout(r, ms))
const old = (content: string, more = {}) => JSON.stringify({ title: 'Старая', content: para(content), base: 1, at: 5, ...more })

beforeEach(() => {
  user = `g${++n}`; pages = new Map(); asked = []; trouble = writes = config = undefined
  storage = browserStorage()
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    asked.push(`${method} ${url.replace('/api/v1/', '')}`)
    const how = trouble ?? (method === 'PATCH' ? writes : undefined)
    if (how === 'down') throw new TypeError('Failed to fetch')
    if (how) return Response.json({ error: 'trouble' }, { status: how })
    if (url.endsWith('sync/config')) return config ?? Response.json({ collab: false, epoch: 'a1' })
    const id = /pages\/([^/?]+)$/.exec(url)?.[1]
    return id && pages.has(id) ? Response.json({ id, updatedAt: 2 }) : Response.json({ error: 'not found' }, { status: 404 })
  })
})
afterEach(() => { IDBObjectStore.prototype.put = put })
const refuse = () => { IDBObjectStore.prototype.put = function (...args) { if (this.name === 'recovery') throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, args) } }

describe('a page deleted while it is written in alone', () => {
  it('open: the text goes to the list whole, the person is told once, and what is typed after goes into the same entry', async () => {
    const app = await visit(), { q, type } = app.open('p')
    type('Не успело.')
    await vi.waitFor(async () => expect(await app.kept()).toHaveLength(1))
    expect((await app.kept())[0]).toMatchObject({ reason: 'page', value: { pageId: 'p', title: 'Жизнь', text: 'Не успело.', personId: 'person-1' } })
    await vi.waitFor(() => expect(drafts()).toEqual([]))
    expect(q.dirty()).toBe(false)
    expect(q.state()).toEqual({ kind: 'rejected', status: 404 })
    type('Не успело. И ещё.')
    q.detach()
    await vi.waitFor(async () => expect((await app.kept()).map((k) => k.value.text)).toEqual(['Не успело. И ещё.']))
    expect(app.told).toHaveBeenCalledTimes(1)
    expect(app.told).toHaveBeenCalledWith('deleted')
    expect(app.trouble).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(drafts()).toEqual([]))
  })
  it('closed at once: the same, with no word of opening a page that is gone', async () => {
    const app = await visit(), { q, type } = app.open('p')
    type('Закрыто сразу.')
    q.detach()
    await vi.waitFor(async () => { expect((await app.kept()).map((k) => k.value.text)).toEqual(['Закрыто сразу.']); expect(drafts()).toEqual([]) })
    expect(app.trouble).not.toHaveBeenCalled()
    expect(app.told).toHaveBeenCalledTimes(1)
  })
  it('only the title changed while the text was on its way to the list: the new title is not taken away with the old draft', async () => {
    const app = await visit()
    storage.setItem('page-draft:p', old('Черновик.', { user }))
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'recovery' && storage.getItem('page-draft:p')?.includes('"Старая"')) storage.setItem('page-draft:p', old('Черновик.', { user, title: 'Новое имя', at: 6 }))
      return put.apply(this, args)
    }
    await app.keepGoneDrafts()
    const titles = (await app.kept()).map((k) => k.value.title)
    expect([...titles, ...drafts().map((k) => JSON.parse(storage.getItem(k)!).title)]).toContain('Новое имя')
  })
  it('the list cannot be written: the draft stays, and the next visit moves it, once', async () => {
    refuse()
    const app = await visit(), { type } = app.open('p')
    type('Некуда положить.')
    await vi.waitFor(() => expect(asked).toContain('GET sync/config'))
    await later(50)
    expect(drafts()).toEqual(['page-draft:p'])
    expect(app.told).not.toHaveBeenCalled()
    IDBObjectStore.prototype.put = put
    const next = await visit()
    await next.keepGoneDrafts()
    expect((await next.kept()).map((k) => k.value.text)).toEqual(['Некуда положить.'])
    expect(drafts()).toEqual([])
    await (await visit()).keepGoneDrafts()
    expect(await (await visit()).kept()).toHaveLength(1)
  })
  it.each([['no line', 'down'], ['an ended session', 401], ['another role', 403], ['a server in trouble', 500], ['a server starting', 503]] as const)('%s moves nothing', async (_what, answer) => {
    trouble = answer
    const app = await visit(), { q, type } = app.open('p')
    type('Ждёт.')
    await later(80)
    await app.keepGoneDrafts()
    expect(await app.kept()).toEqual([])
    expect(app.told).not.toHaveBeenCalled()
    expect(q.dirty()).toBe(true)
    expect(app.loadDraft('p', user)?.content).toEqual(para('Ждёт.'))
    q.dispose()
  })
  it('a write answered 404 while the page can be read, or by something that is not Folkbranch, moves nothing', async () => {
    pages.set('p', 1); writes = 404
    const app = await visit()
    storage.setItem('page-draft:p', old('Есть.', { user }))
    await app.keepGoneDrafts()
    pages.clear(); writes = undefined; config = new Response('<h1>404</h1>', { status: 404 })
    await app.keepGoneDrafts()
    expect(await app.kept()).toEqual([])
    expect(drafts()).toEqual(['page-draft:p'])
  })
})

describe('drafts already in the browser', () => {
  it('of pages that are gone become visible; of pages that are there, and of other people, stay as they are', async () => {
    pages.set('here', 1)
    storage.setItem('page-draft:here', old('Страница есть.', { user }))
    storage.setItem('page-draft:gone', old('Без имени автора.'))
    storage.setItem(`kept-draft:${user}:left`, old('Оставлено при выходе.', { user }))
    storage.setItem('page-draft:theirs', old('Чужое.', { user: 'someone' }))
    storage.setItem('kept-draft:someone:gone', old('Тоже чужое.', { user: 'someone' }))
    const app = await visit()
    await app.keepGoneDrafts()
    expect((await app.kept()).map((k) => k.value.text).sort()).toEqual(['Без имени автора.', 'Оставлено при выходе.'])
    expect(drafts().sort()).toEqual(['kept-draft:someone:gone', 'page-draft:here', 'page-draft:theirs'])
    expect(app.told).toHaveBeenCalledTimes(1)
    expect(asked.some((a) => a.includes('theirs'))).toBe(false)
  })
  it('two of one page, one left at a sign-out and one after it, are both kept', async () => {
    storage.setItem('page-draft:p', old('Второй.', { user }))
    storage.setItem(`kept-draft:${user}:p`, old('Первый.', { user }))
    const app = await visit()
    await app.keepGoneDrafts()
    expect((await app.kept()).map((k) => k.value.text).sort()).toEqual(['Второй.', 'Первый.'])
    expect(drafts()).toEqual([])
  })
  it('an entry goes back as a page with its own formatting', async () => {
    storage.setItem('page-draft:p', old('Жирный.', { user, personId: 'person-1' }))
    const app = await visit()
    await app.keepGoneDrafts()
    const page = pageFromKept((await app.kept())[0].value)!
    expect(page).toMatchObject({ title: 'Старая', personId: 'person-1', preview: 'Жирный.' })
    expect(page.blocks).toEqual(para('Жирный.'))
  })
})
