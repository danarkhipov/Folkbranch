'use client'
import { draftsLeft } from './autosave'

const pagePrefix = (userId: string) => `fb-page:${userId}:`

function pageKeys(userId: string) {
  try { return Object.keys(localStorage).filter((k) => k.startsWith(pagePrefix(userId))) } catch { return [] }
}

export function hasUnsentText(userId: string) {
  return draftsLeft().length > 0 || pageKeys(userId).some((k) => k.endsWith(':dirty'))
}

function forget(name: string) {
  return new Promise<void>((done) => {
    try {
      const q = indexedDB.deleteDatabase(name)
      // Other tabs may hold the database. The queued delete runs when they close.
      q.onsuccess = q.onerror = q.onblocked = () => done()
    } catch { done() }
  })
}

/** Called only after the user has confirmed discarding unsent text. Keep recovery
 * entries and the mutation outbox separate from the cached page documents. */
export async function signOut(userId: string) {
  const res = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (!res.ok) throw new Error('Sign out failed')
  const keys = pageKeys(userId)
  const names = new Set(['folkbranch-face-prints'])
  for (const key of keys) names.add(key.replace(/:(epoch|dirty)$/, ''))
  try {
    for (const { name } of await indexedDB.databases()) if (name?.startsWith(pagePrefix(userId))) names.add(name)
  } catch { /* Older browsers: the epoch keys above identify the cached pages. */ }
  for (const k of [...draftsLeft(), ...keys]) try { localStorage.removeItem(k) } catch {}
  await Promise.all(Array.from(names, forget))
  location.href = '/login'
}
