/**
 * The words of one page on this device: an IndexedDB database of its own, in the form y-indexeddb gave it (`updates`, one
 * after another; `custom` for notes), so that an earlier version of the app still opens it. Several tabs write into it at
 * once, on a plain http address without Web Locks too, so whatever two tabs must agree on is one transaction here: IndexedDB
 * runs one at a time over a store, in every browser.
 *
 * Three notes make that possible. `epoch`: which of the server's states the words are of; a tab that belongs to another state
 * neither adds to them nor takes them away. `sent`: the server has confirmed every update up to this one; whatever comes after
 * may be the only copy of what somebody typed. `born`: a name of its own for every time the store was begun, for it can be
 * emptied or deleted and begun again under a tab, and the numbers of the updates say nothing of that.
 */
export interface Notes {
  epoch: string | undefined
  /** Undefined in a store that only earlier versions wrote: then nothing is known. As soon as this version writes there it is settled (page-copy.ts). */
  sent: number | undefined
  born: string | undefined
  /** The number of the last update; 0: there is none. */
  last: number
}
/** One transaction's view of the store. */
export interface Step extends Notes {
  after(key: number): Promise<Uint8Array[]>
  add(update: Uint8Array): Promise<number>
  /** The updates up to this one go: they are in a later one. */
  dropTo(key: number): void
  note(name: 'epoch' | 'sent' | 'born', value: string | number): void
  empty(): void
}

const asked = <T>(r: IDBRequest<T>) => new Promise<T>((done, fail) => { r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error) })

/** `onGone`: somebody deleted the store under this tab (a sign-out in another one). */
export function pageStore(name: string, onGone = () => {}) {
  let opening: Promise<IDBDatabase> | null = null
  const open = () => (opening ??= new Promise<IDBDatabase>((done, fail) => {
    const r = indexedDB.open(name, 1)
    r.onupgradeneeded = () => { r.result.createObjectStore('updates', { autoIncrement: true }); r.result.createObjectStore('custom') }
    r.onsuccess = () => {
      const db = r.result
      // Somebody deletes the store, or the browser takes the connection away (a tablet that slept): the next step opens anew.
      db.onversionchange = () => { opening = null; db.close(); onGone() }
      db.onclose = () => { opening = null }
      done(db)
    }
    r.onerror = r.onblocked = () => fail(r.error ?? new Error('blocked'))
  }).catch((e) => { opening = null; throw e }))

  /** `work` gets the transaction in the same breath: it ends by itself when nothing is asked of it. */
  async function begin<T>(work: (tx: IDBTransaction) => Promise<T>, again = true): Promise<T> {
    const db = await open()
    let tx: IDBTransaction
    try { tx = db.transaction(['updates', 'custom'], 'readwrite') } catch (e) {
      opening = null
      if (again && (e as Error).name === 'InvalidStateError') return begin(work, false)
      throw e
    }
    return work(tx)
  }

  return {
    /** Does `work` whole or not at all; resolves once it is on the disk, and throws when it is not. */
    step: <T>(work: (s: Step) => T | Promise<T>): Promise<T> => begin(async (tx) => {
      const over = new Promise<void>((done, fail) => { tx.oncomplete = () => done(); tx.onabort = tx.onerror = () => fail(tx.error ?? new Error('aborted')) })
      const updates = tx.objectStore('updates'), custom = tx.objectStore('custom')
      const read = async () => {
        const [epoch, sent, born, last] = await Promise.all([asked(custom.get('epoch')), asked(custom.get('sent')), asked(custom.get('born')), asked(updates.openKeyCursor(null, 'prev')).then((c) => Number(c?.key ?? 0))])
        return { epoch, sent, born, last } as Notes
      }
      const result = read().then((notes) => work({
        ...notes,
        after: (key) => asked(updates.getAll(IDBKeyRange.lowerBound(key, true))),
        add: (update) => asked(updates.add(update)).then(Number),
        dropTo: (key) => { updates.delete(IDBKeyRange.upperBound(key)) },
        note: (key, value) => { custom.put(value, key) },
        empty: () => { updates.clear(); custom.clear() },
      }))
      const [value] = await Promise.all([result, over])
      return value
    }),
    close() { void opening?.then((db) => db.close(), () => {}); opening = null },
  }
}
export type PageStore = ReturnType<typeof pageStore>

/** Whether something in the store may wait for the server. Where this version has written, what is not known to be sent waits; a store it has never touched says nothing, and its marks are asked (page-cache.ts). */
const owes = (s: Notes) => s.last > 0 && (s.sent === undefined ? s.epoch !== undefined : s.sent < s.last)

/** The same, asked of a page nobody has open here. */
export async function storeOwes(name: string): Promise<boolean> {
  const store = pageStore(name)
  try { return await store.step(owes) } catch { return false } finally { store.close() }
}

/** Empties a store whose every word the server has. False: something in it is not confirmed, or it cannot be read; it stays. */
export async function emptySaved(name: string): Promise<boolean> {
  const store = pageStore(name)
  try { return await store.step((s) => { if (owes(s)) return false; s.empty(); return true }) } catch (e) {
    // Made by something that never wrote a word into it.
    return (e as Error).name === 'NotFoundError'
  } finally { store.close() }
}
