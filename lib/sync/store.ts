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

export interface Stored<T = unknown> { key: string; value: T }

export interface DurableStore {
  /** Keeps `value`; resolves to whether it reached the disk (false: memory only). */
  put(kind: Kind, key: string, value: unknown): Promise<boolean>
  delete(kind: Kind, key: string): Promise<void>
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
  const open = () => (opening ??= new Promise<IDBDatabase | null>((resolve) => {
    if (!idb) return resolve(null)
    try {
      const r = idb.open(name, VERSION)
      r.onupgradeneeded = () => { for (const k of KINDS) if (!r.result.objectStoreNames.contains(k)) r.result.createObjectStore(k) }
      r.onsuccess = () => {
        const db = r.result
        // Another tab of a newer version wants the database: this one lets go rather than blocking it.
        db.onversionchange = () => { db.close(); opening = null }
        resolve(db)
      }
      r.onerror = () => resolve(null)
      r.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  }))
  /** Records read from the disk once, at the first `all`, then kept in memory with every later write. */
  const loaded = new Set<Kind>()

  return {
    async put(kind, key, value) {
      await mem.put(kind, key, value)
      const db = await open()
      if (!db) { ok = false; return false }
      try {
        const tx = db.transaction(kind, 'readwrite')
        tx.objectStore(kind).put(JSON.stringify(value), key)
        await done(tx)
        ok = true
      } catch {
        // A full quota or a closed database: the value lives in memory, and the page says it is not kept on this device.
        ok = false
      }
      return ok
    },
    async delete(kind, key) {
      await mem.delete(kind, key)
      const db = await open()
      if (!db) return
      try {
        const tx = db.transaction(kind, 'readwrite')
        tx.objectStore(kind).delete(key)
        await done(tx)
      } catch {
        // Left on the disk: the next start finds it, and the server's receipts make sending it again harmless.
      }
    },
    async all<T>(kind: Kind) {
      if (!loaded.has(kind)) {
        loaded.add(kind)
        const db = await open()
        if (db) {
          try {
            const tx = db.transaction(kind, 'readonly')
            const store = tx.objectStore(kind)
            const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())])
            for (let i = 0; i < keys.length; i++) {
              const key = String(keys[i])
              if (mem.data[kind].has(key)) continue
              let value: unknown
              try {
                value = JSON.parse(values[i] as string)
              } catch {
                // Unreadable: kept as it was, apart, for the person to export. Never dropped.
                value = { corrupt: true, raw: String(values[i]).slice(0, 5_000_000), from: kind }
                if (kind !== 'recovery') {
                  await mem.put('recovery', `corrupt:${kind}:${key}`, value)
                  try { const t2 = db.transaction(['recovery', kind], 'readwrite'); t2.objectStore('recovery').put(JSON.stringify(value), `corrupt:${kind}:${key}`); t2.objectStore(kind).delete(key); await done(t2) } catch {}
                  continue
                }
              }
              mem.data[kind].set(key, value)
            }
          } catch {
            ok = false
          }
        } else ok = false
      }
      return mem.all<T>(kind)
    },
    durable: () => ok,
  }
}
