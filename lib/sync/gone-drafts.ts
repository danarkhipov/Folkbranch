/**
 * Text of a page edited alone (lib/save-queue.ts) whose page is no longer in the archive. Its draft would wait for ever to be
 * offered in a page nobody can open, so it goes to the recovery list, by the rules of the pages edited together (page-aside.ts):
 * written there first, seen to be on the disk, and only then taken from the drafts.
 */
import { clearDraft, draftPages, hashText, loadDraft, type Draft } from '../autosave'
import { timeLimit } from '../util/time-limit'
import { refusedStorage } from '../util/stored'
import { plainText } from './kept-page'
import { announceRestored, keepAside, serverNow, within } from './session'

/**
 * Whether the server says that there is no such page. A write that changes nothing is asked first: to someone who may no longer
 * edit it says so (403), where a reading would call a page of a hidden relative missing. No line, an ended session and a server
 * in trouble are not an answer.
 */
async function isGone(id: string) {
  const path = `/api/v1/pages/${encodeURIComponent(id)}`
  const status = (init?: RequestInit) => fetch(path, { ...init, signal: timeLimit() }).then((r) => r.status, () => 0)
  return await status({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' }) === 404 && await status() === 404 && !!(await serverNow())
}

// The same draft is one entry however often it is tried, and a longer text of it takes the shorter one's place.
const entryOf = (id: string, draft: Draft) => `page:${id}:draft:${draft.line ?? hashText(JSON.stringify([draft.title, draft.content]))}`

const wordsOf = (content: unknown) => (Array.isArray(content) ? content : []).map((block) => plainText(block).join('').trim()).filter(Boolean).join('\n')

async function moveDraft(user: string, id: string, draft: Draft) {
  const value = { pageId: id, title: draft.title, text: wordsOf(draft.content), content: draft.content, ...(draft.personId ? { personId: draft.personId } : {}) }
  if (!(await within(keepAside(user, entryOf(id, draft), 'page', value)))) { refusedStorage(); return false }
  // Typed on meanwhile: the newer draft stays, for its own turn.
  const now = loadDraft(id, user)
  if (now && JSON.stringify([now.title, now.content]) === JSON.stringify([draft.title, draft.content])) clearDraft(id, user)
  return true
}

/** Entries the person was told of. */
const told = new Set<string>()
/** Moves this account's drafts of a page that is gone. True when their text is in the recovery list. */
export async function keepGoneDraft(user: string, id: string, quiet = false): Promise<boolean> {
  if (!(await isGone(id))) return false
  let moved = 0, news = false
  // Two at most: one in the page's place, one left at a sign-out.
  for (let draft = loadDraft(id, user); draft && moved < 2; draft = loadDraft(id, user)) {
    if (!(await moveDraft(user, id, draft))) return false
    moved++
    news ||= !told.has(entryOf(id, draft))
    told.add(entryOf(id, draft))
  }
  if (news && !quiet) announceRestored('deleted')
  return moved > 0
}

/** At the start of the app: the drafts of earlier visits and versions, those of pages that are gone. */
export const keepGoneDrafts = (user: string) => (looking ??= look(user).finally(() => { looking = null }))
let looking: Promise<void> | null = null
async function look(user: string) {
  let any = false
  for (const id of draftPages(user)) any = (await keepGoneDraft(user, id, true)) || any
  if (any) announceRestored('deleted')
}
