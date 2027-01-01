'use client'
// Signing out removes nothing a person wrote. What has not reached the server stays on this device under the account
// that wrote it, and the person is told so; only copies of what the server already holds go (lib/device-data.ts).
import { ownDrafts, setAsideDrafts, unkeptDrafts } from './autosave'
import { carryChats, loadChats, unkeptChats } from './chat-store'
import { fixedDatabases, forgottenAtSignOut } from './device-data'
import { flushSaves } from './save-queue'
import { settledSync, sync } from './sync'

const pagePrefix = (userId: string) => `fb-page:${userId}:`

/** What is stored there now; nothing where the browser does not let the app look. */
function storedKeys() {
  try { return Object.keys(localStorage) } catch { return [] }
}

/** Sends what can be sent, then says what still waits on this device and what this browser cannot keep. */
export async function unsentAtSignOut(userId: string, ms = 5000) {
  await Promise.race([Promise.all([flushSaves(ms), settledSync(ms), carryChats(userId)]), new Promise((r) => setTimeout(r, ms))])
  const outbox = await sync.unsent()
  const lostChanges = outbox.durable ? 0 : outbox.count
  return {
    waiting: outbox.count - lostChanges + loadChats(userId).length + ownDrafts(userId) + sync.unsentPages(userId).length > 0,
    lost: lostChanges + outbox.unkeptPages + unkeptDrafts() + unkeptChats() > 0,
  }
}

/** What the person is asked before signing out, in the words of whoever `t` speaks to. */
export function signOutQuestions(t: (phrase: string) => string, { waiting, lost }: { waiting: boolean; lost: boolean }) {
  return [
    ...(lost ? [t('Some of what you wrote has not reached the server yet, and this browser cannot keep it. It will be gone after you sign out.')] : []),
    ...(waiting ? [t('Some of what you wrote has not reached the server yet. It stays on this device for your account, and is sent or offered to you again when you sign in here.')] : []),
  ]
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

export async function signOut(userId: string) {
  const res = await fetch('/api/auth/sign-out', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
  if (!res.ok) throw new Error('Sign out failed')
  await sync.stored()
  setAsideDrafts(userId)
  const others = new Set(fixedDatabases(userId)), pages = new Set<string>(), prefix = pagePrefix(userId)
  // A browser that cannot list its databases: the marks of the cached pages name them.
  for (const k of storedKeys()) if (k.startsWith(prefix)) pages.add(k.replace(/:(epoch|dirty|owed|synced)$/, ''))
  try {
    for (const { name } of await indexedDB.databases()) if (name && forgottenAtSignOut('idb', name, userId)) (name.startsWith(prefix) ? pages : others).add(name)
  } catch { /* Older browsers: the names above. */ }
  const unsent = () => sync.unsentPages(userId)
  await Promise.all([...Array.from(others, forget), ...Array.from(pages, async (name) => {
    // A page with unsent text is not a copy of the server's: it and its marks stay until it is sent. The store itself is asked
    // too, in one step with emptying it: another tab may be writing into it at this moment.
    if (unsent().includes(name) || !(await sync.emptySaved(name)) || unsent().includes(name)) return
    for (const k of storedKeys()) if (k.startsWith(`${name}:`)) try { localStorage.removeItem(k) } catch {}
    await forget(name)
  })])
  for (const k of storedKeys()) if (!k.startsWith(prefix) && forgottenAtSignOut('local', k, userId)) try { localStorage.removeItem(k) } catch {}
  location.href = '/login'
}
