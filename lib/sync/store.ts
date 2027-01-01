/**
 * Where the sync engine keeps what is not on the server yet: this browser's IndexedDB, one database per account
 * (`folkbranch-sync:<user id>`), so on a shared computer nobody else's page ever sends or shows it.
 *
 * Every call is safe: it never throws into the page. When IndexedDB cannot be opened or refuses a write (a private window, a
 * full quota, a broken database) the value stays in this tab's memory and `durable` says so; the engine then tells the person
 * that closing the tab would lose it. A stored record that cannot be read back is never dropped: it is moved, as it was, to the
 * recovery list, which the person can export from Settings.
 */
export type Kind = 'outbox' | 'recovery' | 'meta'
export const KINDS: Kind[] = ['outbox', 'recovery', 'meta']

/** `unkept`: this browser would not write it down; it is in this tab alone. */
export interface Stored<T = unknown> { key: string; value: T; unkept?: boolean }

export interface DurableStore {
  /** Keeps `value`; resolves to whether it reached the disk (false: memory only). */
  put(kind: Kind, key: string, value: unknown): Promise<boolean>
  delete(kind: Kind, key: string): Promise<void>
  /**
   * Takes a record from one list to another in one step, so that no refusal (a full disk) leaves it in neither. False: nothing
   * was moved, and the record is where it was.
   */
  move(from: Kind, key: string, to: Kind, newKey: string, value: unknown): Promise<boolean>
  all<T = unknown>(kind: Kind): Promise<Stored<T>[]>
  /** Whether the last write reached the disk. */
  durable(): boolean
}

/** Memory only: for tests, and the fallback when the browser has no usable IndexedDB. */
export function memoryStore(): DurableStore & { data: Record<Kind, Map<string, unknown>> } {
  const data = { outbox: new Map(), recovery: new Map(), meta: new Map() } as Record<Kind, Map<string, unknown>>
  return {
    data,
    async put(kind, key, value) { data[kind].set(key, structuredClone(value)); return false },
    async delete(kind, key) { data[kind].delete(key) },
    async move(from, key, to, newKey, value) { data[to].set(newKey, structuredClone(value)); data[from].delete(key); return true },
    async all<T>(kind: Kind) { return [...data[kind]].map(([key, value]) => ({ key, value: structuredClone(value) as T })) },
    durable: () => false,
  }
}

const VERSION = 1

function request<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
}

function done(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('aborted')) })
}

/**
 * IndexedDB, mirrored in memory. The memory copy is what is read while the tab lives; the disk is what a reload or a crash
 * finds. Records are kept as JSON text, so a value the browser cannot clone never reaches the disk half-written.
 */
export function indexedStore(name: string, idb: IDBFactory | null = typeof indexedDB === 'undefined' ? null : indexedDB): DurableStore {
  const mem = memoryStore()
  let ok = true
  let opening: Promise<IDBDatabase | null> | null = null
  /** The database was here once: when it does not open now, what it holds is still on the disk. */
  let there = false
  const open = () => (opening ??= new Promise<IDBDatabase | null>((resolve) => {
    if (!idb) return resolve(null)
    // Not for good: the next write asks again.
    const no = () => { opening = null; resolve(null) }
    try {
      const r = idb.open(name, VERSION)
      r.onupgradeneeded = () => { for (const k of KINDS) if (!r.result.objectStoreNames.contains(k)) r.result.createObjectStore(k) }
      r.onsuccess = () => {
        const db = r.result
        there = true
        // Another tab of a newer version wants the database: this one lets go rather than blocking it.
        db.onversionchange = () => { db.close(); opening = null }
        // The browser took the connection away (a tablet that slept).
        db.onclose = () => { opening = null }
        resolve(db)
      }
      r.onerror = no
      r.onblocked = no
    } catch { no() }
  }))
  /** One transaction, on a new connection when the old one turns out to be gone. Throws when it did not reach the disk; null: there is no database. */
  async function commit(kinds: Kind[], work: (tx: IDBTransaction) => void): Promise<true | null> {
    for (let again = true; ; again = false) {
      const db = await open()
      if (!db) return null
      let tx: IDBTransaction
      try { tx = db.transaction(kinds, 'readwrite') } catch (e) {
        opening = null
        if (again && (e as Error).name === 'InvalidStateError') continue
        throw e
      }
      work(tx)
      await done(tx)
      return true
    }
  }
  /** Entries of the recovery list that this browser would not keep: they are in this tab alone. */
  const only = new Set<string>()
  /** Records read from the disk once, at the first `all`, then kept in memory with every later write. */
  const loaded = new Map<Kind, Promise<unknown>>()
  /** Resolves to the keys that are on the disk; null when it cannot be read. */
  async function load(kind: Kind, again = true): Promise<Set<string> | null> {
    const db = await open()
    if (!db) { ok = false; return null }
    try {
      const store = db.transaction(kind, 'readonly').objectStore(kind)
      const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())])
      const found = new Set<string>()
      for (let i = 0; i < keys.length; i++) {
        const key = String(keys[i])
        found.add(key)
        if (kind === 'recovery' ? only.has(key) : mem.data[kind].has(key)) continue
        let value: unknown
        try {
          value = JSON.parse(values[i] as string)
        } catch {
          // Unreadable: kept as it was, apart, for the person to export. Never dropped.
          value = { corrupt: true, raw: String(values[i]), from: kind }
          if (kind !== 'recovery') { await self.move(kind, key, 'recovery', `corrupt:${kind}:${key}`, value); continue }
        }
        mem.data[kind].set(key, value)
      }
      return found
    } catch (e) {
      opening = null
      if (again && (e as Error).name === 'InvalidStateError') return load(kind, false)
      ok = false
      return null
    }
  }

  const self: DurableStore = {
    async put(kind, key, value) {
      // Until the disk has it, it is not kept: another page of this tab may be looking for a place its words are already in.
      if (kind === 'recovery') only.add(key)
      await mem.put(kind, key, value)
      try {
        ok = !!(await commit([kind], (tx) => tx.objectStore(kind).put(JSON.stringify(value), key)))
      } catch {
        // A full quota or a closed database: the value lives in memory, and the page says it is not kept on this device.
        ok = false
      }
      if (ok) only.delete(key)
      return ok
    },
    async delete(kind, key) {
      await mem.delete(kind, key)
      only.delete(key)
      // Left on the disk: the next start finds it, and the server's receipts make sending it again harmless.
      await commit([kind], (tx) => tx.objectStore(kind).delete(key)).catch(() => {})
    },
    async move(from, key, to, newKey, value) {
      try {
        const kept = await commit([from, to], (tx) => { tx.objectStore(to).put(JSON.stringify(value), newKey); tx.objectStore(from).delete(key) })
        // With no database there is nothing of it on the disk to lose; one that was here and does not open still holds the record.
        ok = !!kept
        if (!kept && there) return false
      } catch {
        ok = false
        return false
      }
      if (to === 'recovery' && !ok) only.add(newKey)
      return mem.move(from, key, to, newKey, value)
    },
    async all<T>(kind: Kind) {
      // The recovery list is every tab's: read anew each time, or this one would not know what another has kept or removed.
      if (kind === 'recovery') {
        const known = new Set(mem.data.recovery.keys())
        const read = await load(kind)
        if (read) for (const key of known) if (!read.has(key) && !only.has(key)) mem.data.recovery.delete(key)
        return (await mem.all<T>(kind)).map((e) => (only.has(e.key) ? { ...e, unkept: true } : e))
      }
      if (!loaded.has(kind)) loaded.set(kind, load(kind).then((read) => { if (!read) loaded.delete(kind) }))
      await loaded.get(kind)
      return mem.all<T>(kind)
    },
    durable: () => ok,
  }
  return self
}
