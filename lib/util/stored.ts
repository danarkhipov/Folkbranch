// What this browser keeps for this device (localStorage), read and written without ever throwing: a private window, a
// sandboxed frame, a full disk or the server (no storage at all) answer "nothing saved" and "not kept" instead.
// For a choice several components read at once, `storedValue` keeps one copy in memory and tells every listener;
// hand its `subscribe` and `get` to React's useSyncExternalStore.

/** The saved text, or null when nothing is saved or storage cannot be read. */
export function readStored(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

/** Saves the text; false when this browser does not keep it (the value then lives only as long as the page). */
export function writeStored(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true } catch { refusedStorage(); return false }
}

let refused = false
const watching = new Set<() => void>()
/** A write did not reach the browser's store (a full disk or quota, a private window). */
export function refusedStorage() {
  refused = true
  for (const l of [...watching]) l()
}
/** Calls `say` the first time a write is refused, at once when one already was; returns the way to stop. */
export function onStorageRefused(say: () => void) {
  let said = false
  const once = () => { if (!said) { said = true; say() } }
  watching.add(once)
  if (refused) once()
  return () => { watching.delete(once) }
}

export function removeStored(key: string): void {
  try { localStorage.removeItem(key) } catch { /* nothing to remove */ }
}

export interface StoredValue<T> {
  /** The value: read from storage on first use, through `parse`, then kept in memory (a stable snapshot). */
  get: () => T
  /** Replaces the value, saves it as JSON when storage allows, and tells every listener. */
  set: (value: T) => void
  subscribe: (listener: () => void) => () => void
}

/**
 * One value of this device kept under `key` as JSON. `parse` gets what was saved (null when nothing, or when storage
 * cannot be read) and must turn anything, damaged or from an older build, into a valid value.
 */
export function storedValue<T>(key: string, parse: (raw: string | null) => T): StoredValue<T> {
  const listeners = new Set<() => void>()
  let current: { value: T } | null = null
  const get = () => (current ??= { value: parse(readStored(key)) }).value
  return {
    get,
    set(value) {
      current = { value }
      writeStored(key, JSON.stringify(value))
      for (const l of listeners) l()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
