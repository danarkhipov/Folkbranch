// A page's copy on this device when the server's page is no longer the one it was made from: an archive put back from a copy, a
// page that is gone. What was typed is kept in the recovery list first, that is seen to be true, and only then does the
// device's copy go (lib/sync/doc-provider.ts). And what is not that: a lost line, an ended session, another role.
import 'fake-indexeddb/auto'
import * as Y from 'yjs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserStorage, server, type, words } from './support/shared-pages'

// An account of its own for every test: what an earlier one left running keeps to itself.
let n = 0
let user = { id: '', name: 'Anna', color: '#aaa' }
let on: ReturnType<typeof server>
let storage: ReturnType<typeof browserStorage>
const real = IDBObjectStore.prototype.put
const clear = IDBObjectStore.prototype.clear

/** The app opened anew in the same browser: nothing in memory, everything on the device. */
async function visit({ signedIn = true } = {}) {
  vi.resetModules()
  const { startSync, sync } = await import('../lib/sync')
  const provider = await import('../lib/sync/doc-provider')
  let told = 0
  sync.onRestored(() => told++)
  if (signedIn) startSync(user.id)
  return {
    ...provider,
    told: () => told,
    kept: async () => (await sync.recovery()).map((e) => ({ key: e.key, ...(e.value as { reason: string; value: { pageId: string; text: string; title: string } }) })),
    async open(id: string) {
      const resets = vi.fn()
      const page = provider.openDoc(id, user, resets)
      await vi.waitFor(() => { expect(page.phase()).toBe('ready'); expect(on.listening(id)).toBeGreaterThan(0) })
      return Object.assign(page, { resets })
    },
  }
}
/** Typed without a line to the server, and the tab closed: what an earlier visit leaves on the device. */
async function leaveUnsent(id: string, text: string) {
  const page = await (await visit()).open(id)
  on.mute(page.doc.clientID)
  type(page.doc, text)
  await vi.waitFor(async () => expect(await stored(id)).toContain(text))
}
const name = (id: string) => `fb-page:${user.id}:${id}`
const marks = (id: string) => Object.keys(storage).filter((k) => k.startsWith(`${name(id)}:`)).map((k) => k.slice(name(id).length + 1)).sort()
/** The words this device holds of a page, read as a new visit would. */
async function stored(id: string) {
  if (!(await indexedDB.databases()).some((d) => d.name === name(id))) return ''
  const db = await new Promise<IDBDatabase>((done) => { const q = indexedDB.open(name(id)); q.onsuccess = () => done(q.result) })
  const all = db.objectStoreNames.contains('updates') ? await new Promise<Uint8Array[]>((done) => { const q = db.transaction('updates').objectStore('updates').getAll(); q.onsuccess = () => done(q.result) }) : []
  db.close()
  const doc = new Y.Doc()
  for (const u of all) Y.applyUpdate(doc, u)
  return words(doc)
}
const later = (ms: number) => new Promise((r) => setTimeout(r, ms))
const newId = () => `restore-${++n}`

beforeEach(() => {
  user = { ...user, id: `u${++n}` }
  storage = browserStorage()
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('navigator', { onLine: true })
  on = server()
})
afterEach(() => { IDBObjectStore.prototype.put = real; IDBObjectStore.prototype.clear = clear; on.vanish() })
/** The recovery list cannot be written (a full disk); everything else of the browser's storage works. */
const refuseRecovery = () => { IDBObjectStore.prototype.put = function (...args) { if (this.name === 'recovery') throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, args) } }

describe('an archive put back from a copy', () => {
  it('open page, unsent text: kept, then the page starts over from the copy without it', async () => {
    const id = on.page(newId(), 'As it was.')
    const app = await visit()
    const page = await app.open(id)
    on.trouble = 'down'
    on.cut()
    type(page.doc, 'Not sent yet.')
    on.page(id, 'As it was.')
    on.trouble = undefined
    await vi.waitFor(() => expect(page.resets).toHaveBeenCalledTimes(1), 8000)
    expect(await app.kept()).toMatchObject([{ reason: 'page', value: { pageId: id, title: 'Life', text: expect.stringContaining('Not sent yet.') } }])
    expect(app.told()).toBe(1)
    const again = await app.open(id)
    expect(words(again.doc)).toBe('<paragraph>As it was.</paragraph>')
    expect(on.text(id)).not.toContain('Not sent yet.')
    again.destroy()
  })
  it('a page closed offline with unsent text: kept at the next start, once, and the page is not touched', async () => {
    const id = on.page(newId(), 'As it was.')
    await leaveUnsent(id, 'Closed offline.')
    on.page(id, 'As it was.')
    on.trouble = undefined
    const app = await visit()
    await vi.waitFor(async () => { expect(await app.kept()).toHaveLength(1); expect(marks(id)).toEqual([]) }, 8000)
    expect((await app.kept())[0].value.text).toContain('Closed offline.')
    expect(await stored(id)).toBe('')
    expect(on.text(id)).toBe('<paragraph>As it was.</paragraph>')
    expect(await (await visit()).kept()).toHaveLength(1)
  })
  it('before the outbox has started, it is kept all the same', async () => {
    const id = on.page(newId(), 'As it was.')
    const app = await visit({ signedIn: false })
    const page = await app.open(id)
    on.trouble = 'down'
    on.cut()
    type(page.doc, 'Nobody to keep it.')
    on.page(id, 'As it was.')
    on.trouble = undefined
    await vi.waitFor(() => expect(page.resets).toHaveBeenCalled(), 8000)
    expect((await (await visit()).kept()).map((k) => k.value.text)).toEqual([expect.stringContaining('Nobody to keep it.')])
  })
  it('the recovery list cannot be written: the copy stays, the page opens from the server, and the next visit keeps it once', async () => {
    const id = on.page(newId(), 'As it was.')
    await leaveUnsent(id, 'Nowhere to put it.')
    on.page(id, 'As it was.')
    on.trouble = undefined
    refuseRecovery()
    const app = await visit()
    await later(300)
    expect(await stored(id)).toContain('Nowhere to put it.')
    expect(marks(id)).toContain('dirty')
    // The person opens the page meanwhile: the restored text, editable, and the old text neither merged nor lost.
    const resets = vi.fn()
    let page = app.openDoc(id, user, resets)
    await vi.waitFor(() => expect(resets).toHaveBeenCalledTimes(1), 8000)
    page = app.openDoc(id, user, resets)
    await vi.waitFor(() => { expect(page.phase()).toBe('ready'); expect(words(page.doc)).toBe('<paragraph>As it was.</paragraph>') }, 8000)
    type(page.doc, 'Typed after.')
    await vi.waitFor(() => expect(on.text(id)).toContain('Typed after.'), 8000)
    await later(100)
    expect(resets).toHaveBeenCalledTimes(1)
    page.destroy()
    expect(on.text(id)).not.toContain('Nowhere to put it.')
    expect(await stored(id)).toContain('Nowhere to put it.')
    expect(marks(id)).toEqual(['dirty', 'epoch', 'owed'])
    expect(app.told()).toBe(0)
    // Room again.
    IDBObjectStore.prototype.put = real
    const next = await visit()
    await vi.waitFor(async () => { expect(await next.kept()).toHaveLength(1); expect(marks(id)).toEqual([]) }, 8000)
    expect((await next.kept())[0].value.text).toContain('Nowhere to put it.')
    expect(await (await visit()).kept()).toHaveLength(1)
  })
  it('the tab closed after keeping and before letting go: the next visit makes no second entry', async () => {
    const id = on.page(newId(), 'As it was.')
    await leaveUnsent(id, 'Kept in two steps.')
    on.page(id, 'As it was.')
    on.trouble = undefined
    IDBObjectStore.prototype.clear = function () { throw new DOMException('closed', 'InvalidStateError') }
    const app = await visit()
    await vi.waitFor(async () => expect(await app.kept()).toHaveLength(1), 8000)
    await later(100)
    expect(await stored(id)).toContain('Kept in two steps.')
    // Still known for what it is: not taken for a copy of the restored page.
    expect(marks(id)).toContain('epoch')
    IDBObjectStore.prototype.clear = clear
    const next = await visit()
    await vi.waitFor(() => expect(marks(id)).toEqual([]), 8000)
    expect(await next.kept()).toHaveLength(1)
    expect(on.text(id)).toBe('<paragraph>As it was.</paragraph>')
  })
  it('two tabs with different words of one page: both are kept', async () => {
    const id = on.page(newId(), 'As it was.')
    const one = await visit()
    const a = await one.open(id)
    const two = await visit()
    const b = await two.open(id)
    on.trouble = 'down'
    on.cut()
    type(a.doc, 'From one tab.')
    type(b.doc, 'From the other.')
    on.page(id, 'As it was.')
    on.trouble = undefined
    await vi.waitFor(() => { expect(a.resets).toHaveBeenCalled(); expect(b.resets).toHaveBeenCalled() }, 8000)
    const texts = (await (await visit()).kept()).map((k) => k.value.text).join('|')
    expect(texts).toContain('From one tab.')
    expect(texts).toContain('From the other.')
  })
})

describe('a page the server no longer has', () => {
  const gone = async (how: (id: string) => void) => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    on.trouble = 'down'
    on.cut()
    type(page.doc, 'Not sent yet.')
    how(id)
    on.trouble = undefined
    return { id, app, page }
  }
  it('missing from the restored copy: the unsent text goes to the recovery list, the person is told once, and the asking stops', async () => {
    const { id, app, page } = await gone((id) => { on.remove(id); on.archive = 'archive-2' })
    await vi.waitFor(async () => expect(await app.kept()).toHaveLength(1), 8000)
    expect((await app.kept())[0].value.text).toContain('Not sent yet.')
    expect(app.told()).toBe(1)
    expect(page.phase()).toBe('gone')
    const asked = on.asked(id)
    await later(2500)
    expect(on.asked(id)).toBe(asked)
    expect(marks(id)).toEqual([])
    const next = await visit()
    await later(100)
    expect(next.told()).toBe(0)
    expect(on.asked(id)).toBe(asked)
  })
  it('deleted by someone while the line is up: the words that could not be saved are kept', async () => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    on.pages.delete(id)
    type(page.doc, 'Too late.')
    await vi.waitFor(async () => expect((await app.kept()).map((k) => k.value.text)).toEqual([expect.stringContaining('Too late.')]), 8000)
    expect(app.told()).toBe(1)
    expect(page.phase()).toBe('gone')
  })
  it('closed offline, then deleted: kept at the next start', async () => {
    const id = on.page(newId(), 'Whole page.')
    await leaveUnsent(id, 'Closed offline.')
    on.pages.delete(id)
    on.trouble = undefined
    const app = await visit()
    await vi.waitFor(async () => { expect(await app.kept()).toHaveLength(1); expect(marks(id)).toEqual([]) }, 8000)
  })
  it('deleted with everything saved: nobody is told, the asking stops, and this device keeps its copy', async () => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    on.remove(id)
    await vi.waitFor(() => expect(page.phase()).toBe('gone'), 8000)
    await later(100)
    expect(await app.kept()).toEqual([])
    expect(app.told()).toBe(0)
    expect(await stored(id)).toContain('Whole page.')
  })
  it('gone with a restore, everything saved: the archive has it nowhere now, so this copy is kept', async () => {
    const id = on.page(newId(), 'Made after the backup.')
    const app = await visit()
    await vi.waitFor(() => expect(storage.getItem(`folkbranch-sync-epoch:${user.id}`)).toBe('archive-1'))
    await app.open(id)
    on.archive = 'archive-2'
    on.remove(id)
    await vi.waitFor(async () => expect((await app.kept()).map((k) => k.value.text)).toEqual([expect.stringContaining('Made after the backup.')]), 8000)
  })
  it('the list cannot be written: the copy stays for the next visit', async () => {
    refuseRecovery()
    const { id, app } = await gone((id) => on.remove(id))
    await later(2500)
    expect(await stored(id)).toContain('Not sent yet.')
    expect(marks(id)).toContain('dirty')
    expect(app.told()).toBe(0)
    IDBObjectStore.prototype.put = real
    const next = await visit()
    await vi.waitFor(async () => expect(await next.kept()).toHaveLength(1), 8000)
  })
})

describe('trouble that is not a page gone', () => {
  it.each([['no line at all', 'down'], ['a session that ended', 401], ['another role', 403], ['a server in trouble', 500], ['a server that is starting', 503]] as const)('%s: the text waits where it is, and goes when the server takes it', async (_what, trouble) => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    on.trouble = trouble
    on.cut()
    type(page.doc, 'Waits.')
    await later(1500)
    expect(page.phase()).toBe('ready')
    expect(await app.kept()).toEqual([])
    expect(app.told()).toBe(0)
    expect(await stored(id)).toContain('Waits.')
    expect(marks(id)).toContain('dirty')
    on.trouble = undefined
    await vi.waitFor(() => expect(on.text(id)).toContain('Waits.'), 12_000)
    await vi.waitFor(() => expect(marks(id)).toEqual(['epoch', 'synced']))
    page.destroy()
  })
  it('a 404 that is not about the page (shared editing turned off, another program at this address) moves nothing', async () => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    on.collab = false
    on.cut()
    type(page.doc, 'Waits.')
    await later(1500)
    expect(await app.kept()).toEqual([])
    expect(page.phase()).toBe('ready')
    expect(await stored(id)).toContain('Waits.')
    page.destroy()
  })
})

describe('what this device holds is looked at before it is called saved', () => {
  it('a slow disk: words of an earlier visit that load after the server has answered are sent, not taken for sent', async () => {
    const id = on.page(newId(), 'Whole page.')
    await leaveUnsent(id, 'Slow to load.')
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (this: IDBFactory, ...args: Parameters<IDBFactory['open']>) {
      const real = open.apply(this, args)
      if (args[0] !== name(id)) return real
      // Answers two seconds late, past the time the page waits before it asks the server.
      const slow = { get result() { return real.result }, onsuccess: null as null | ((e: unknown) => void), onerror: null, onupgradeneeded: null as null | ((e: unknown) => void) }
      real.onsuccess = () => setTimeout(() => slow.onsuccess?.({ target: real }), 2000)
      real.onupgradeneeded = (e) => slow.onupgradeneeded?.(e)
      return slow as unknown as IDBOpenDBRequest
    } as IDBFactory['open']
    try {
      const before = on.asked(id)
      const app = await visit()
      await vi.waitFor(() => expect(on.asked(id)).toBeGreaterThan(before), 5000)
      await later(200)
      expect(marks(id)).toContain('dirty')
      await vi.waitFor(() => expect(on.text(id)).toContain('Slow to load.'), 8000)
      await vi.waitFor(() => expect(marks(id)).toEqual(['epoch', 'synced']), 5000)
      expect(await app.kept()).toEqual([])
    } finally { IDBFactory.prototype.open = open }
  })
  it('words another tab left in the store before it was closed go with this one\'s', async () => {
    const id = on.page(newId(), 'Whole page.')
    const other = await (await visit()).open(id)
    const page = await (await visit()).open(id)
    on.trouble = 'down'
    on.cut()
    type(other.doc, 'From the closed tab.')
    await vi.waitFor(async () => expect(await stored(id)).toContain('From the closed tab.'))
    // That tab is gone for good: only the store knows its words.
    on.mute(other.doc.clientID)
    on.trouble = undefined
    type(page.doc, 'From this one.')
    await vi.waitFor(() => expect(on.text(id)).toContain('From this one.'), 8000)
    await vi.waitFor(() => expect(on.text(id)).toContain('From the closed tab.'), 8000)
    page.destroy()
  })
  it('a browser that takes the store away does not stop the saving, and the text is put down again', async () => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    await vi.waitFor(() => expect(marks(id)).toEqual(['epoch', 'synced']))
    // As Safari does on a tablet that slept, and as a deletion from another tab does: every connection is closed under the page.
    await new Promise((r) => { const q = indexedDB.deleteDatabase(name(id)); q.onsuccess = r })
    expect(() => type(page.doc, 'After the store went.')).not.toThrow()
    await vi.waitFor(() => expect(on.text(id)).toContain('After the store went.'), 8000)
    on.trouble = 'down'
    on.cut()
    type(page.doc, 'And offline.')
    await vi.waitFor(async () => { const here = await stored(id); expect(here).toContain('After the store went.'); expect(here).toContain('And offline.') }, 3000)
    expect(marks(id)).toContain('dirty')
  })
  it('a browser with no IndexedDB: what was sent is not said to wait for ever', async () => {
    const idb = indexedDB
    vi.stubGlobal('indexedDB', undefined)
    try {
      const id = on.page(newId(), 'Whole page.')
      const page = await (await visit()).open(id)
      type(page.doc, 'Sent.')
      await vi.waitFor(() => { expect(on.text(id)).toContain('Sent.'); expect(marks(id)).toEqual([]) }, 5000)
      page.destroy()
    } finally { vi.stubGlobal('indexedDB', idb) }
  })
  it('a full localStorage: the text is still known to wait, and signing out leaves it', async () => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    await vi.waitFor(() => expect(marks(id)).toEqual(['epoch', 'synced']))
    on.trouble = 'down'
    on.cut()
    storage.full = true
    type(page.doc, 'No room for a mark.')
    await vi.waitFor(async () => expect(await stored(id)).toContain('No room for a mark.'))
    vi.stubGlobal('location', { href: '/' })
    const { signOut, unsentAtSignOut } = await import('../lib/sign-out')
    expect(await unsentAtSignOut(user.id, 100)).toEqual({ waiting: true, lost: false })
    vi.stubGlobal('fetch', async () => new Response('{}'))
    await signOut(user.id)
    expect(await stored(id)).toContain('No room for a mark.')
    void app
  })
  it('a store that refuses the words: the person is told, before and at signing out', async () => {
    const id = on.page(newId(), 'Whole page.')
    const app = await visit()
    const page = await app.open(id)
    await vi.waitFor(() => expect(marks(id)).toEqual(['epoch', 'synced']))
    const { onStorageRefused } = await import('../lib/util/stored')
    const { sync } = await import('../lib/sync')
    const said = vi.fn()
    onStorageRefused(said)
    on.trouble = 'down'
    on.cut()
    const add = IDBObjectStore.prototype.add
    // A quota is refused when the transaction ends, not when the write is asked for.
    IDBObjectStore.prototype.add = function (...args) { const q = add.apply(this, args), tx = this.transaction; if (this.name === 'updates') q.addEventListener('success', () => tx.abort()); return q }
    try {
      type(page.doc, 'Nowhere to keep it.')
      await vi.waitFor(() => expect(said).toHaveBeenCalledTimes(1))
    } finally { IDBObjectStore.prototype.add = add }
    expect(sync.status.get()).toMatchObject({ pending: 1, durable: false })
    const { unsentAtSignOut } = await import('../lib/sign-out')
    expect(await unsentAtSignOut(user.id, 100)).toMatchObject({ lost: true })
    void app
  })
})

describe('whose page a kept text was', () => {
  it.each([['the tab that knows it comes second', [undefined, 'person-1']], ['or first', ['person-1', undefined]], ['or before one with more words', ['person-1', undefined, 'more']]] as const)('stays with the one entry when %s', async (_name, tabs) => {
    const app = await visit(), { partWith } = await import('../lib/sync/page-aside')
    const doc = new Y.Doc()
    type(doc, 'Never sent.')
    for (const who of tabs) {
      if (who === 'more') type(doc, 'And more.')
      const copy = { catchUp: async () => 'all', epoch: () => 'e1', empty: async () => 'gone' } as never
      expect(await partWith({ copy, doc, user: user.id, pageId: 'gone', theirs: null, whole: true, unsent: () => true, personId: who === 'more' ? undefined : who, why: 'deleted' })).toBe(true)
    }
    const kept = await app.kept()
    expect(kept).toHaveLength(1)
    expect(kept[0].value).toMatchObject({ pageId: 'gone', personId: 'person-1', text: expect.stringContaining('Never sent.') })
  })
})

describe('two things that hang on who is first', () => {
  it.each([['written in', true], ['only read', false]])('a page %s, opened before the app had heard which archive this is: gone with a restore, it is still kept whole', async (_how, writes) => {
    const id = on.page(newId(), 'All of it was saved.')
    const app = await visit({ signedIn: false }), { listAside } = await import('../lib/sync/session')
    const page = await app.open(id)
    if (writes) type(page.doc, 'And this.')
    await vi.waitFor(() => expect(page.pending()).toBe(false))
    await later(100)
    // The answer about the archive comes a moment after the page, when nothing more happens in it.
    storage.setItem(`folkbranch-sync-epoch:${user.id}`, on.archive)
    on.archive = 'archive-2'
    on.remove(id)
    await vi.waitFor(async () => expect(JSON.stringify(await listAside(user.id))).toContain(writes ? 'And this.' : 'All of it was saved.'), 5000)
  })
  it('the card closes before the page has heard that it is gone with a restore: it is kept whole all the same', async () => {
    const id = on.page(newId(), 'All of it was saved.')
    const app = await visit()
    const page = await app.open(id)
    await vi.waitFor(() => expect(storage.getItem(`folkbranch-sync-epoch:${user.id}`)).toBe(on.archive))
    // The server restarts with the restored archive; the person is not in it, and their card goes from the screen.
    on.trouble = 'down'
    on.cut()
    page.destroy()
    on.archive = 'archive-2'
    on.pages.delete(id)
    on.trouble = undefined
    await vi.waitFor(async () => expect((await app.kept()).map((k) => k.value.text).join()).toContain('All of it was saved.'), 5000)
  })
  it('the words are in the list already, put there by another tab: this one still says so, once', async () => {
    const app = await visit(), { partWith } = await import('../lib/sync/page-aside'), { keepAside } = await import('../lib/sync/session')
    const doc = new Y.Doc()
    type(doc, 'Never sent.')
    const part = () => partWith({ copy: { catchUp: async () => 'all', epoch: () => 'e1', empty: async () => 'gone' } as never, doc, user: user.id, pageId: 'gone', theirs: null, whole: true, unsent: () => true, why: 'restored' })
    await keepAside(user.id, 'by-another', 'page', { pageId: 'gone', state: Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64') })
    await part(); await part()
    expect([app.told(), (await app.kept()).length]).toEqual([1, 1])
  })
})
