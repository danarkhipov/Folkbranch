import type { Media } from '@/lib/types'
import { sync } from '@/lib/client'
import { readStored, removeStored, writeStored } from '@/lib/util/stored'

const keys = ['caption', 'date', 'place'] as const
export type Patch = Partial<Pick<Media, typeof keys[number]>>
export type Draft = { fields: Patch; seen: Patch }

export function shownPhoto(photo: Media, user: string, changes: ReturnType<typeof sync.pending>) {
  const shown = { ...photo }
  for (const m of changes) {
    if (m.user !== user || m.entity !== 'media' || m.op !== 'update' || m.payload.id !== photo.id) continue
    const patch = m.payload.patch as Patch | undefined
    for (const key of keys) if (typeof patch?.[key] === 'string') shown[key] = patch[key]
  }
  return shown
}

/** Seen is the stored value before typing began, even when a refetch brings another edit during typing. */
export function editDraft(draft: Draft, photo: Media, patch: Patch): Draft {
  const seen = { ...draft.seen }
  for (const key of keys) if (key in patch) seen[key] ??= photo[key]
  return { fields: { ...draft.fields, ...patch }, seen }
}

/** A second edit made while the first was being saved now follows its stored (not display) value. */
export function afterSave(current: Draft, sent: Patch, stored: Patch): Draft {
  const fields = { ...current.fields }, seen = { ...current.seen }
  for (const key of keys) {
    if (!(key in sent)) continue
    if (fields[key] === sent[key]) { delete fields[key]; delete seen[key] }
    else seen[key] = stored[key]
  }
  return { fields, seen }
}

/** A tab can close between typing and the outbox's disk write. Do not remove another tab's newer draft. */
export function photoDraft(user: string, id: string) {
  const epoch = sync.archiveHeard(user)
  const key = `photo-draft:${user}:${epoch ?? ''}:${id}`
  let raw = readStored(key)
  const initial: Draft = { fields: {}, seen: {} }
  try {
    const value = raw && JSON.parse(raw)
    for (const k of keys) {
      if (typeof value?.fields?.[k] === 'string' && typeof value?.seen?.[k] === 'string') {
        initial.fields[k] = value.fields[k]
        initial.seen[k] = value.seen[k]
      }
    }
  } catch { /* A damaged draft cannot be applied. */ }
  return {
    initial,
    sameArchive: () => !epoch || epoch === sync.archiveHeard(user),
    keep(draft: Draft) {
      if (readStored(key) !== raw) return false
      if (!Object.keys(draft.fields).length) {
        removeStored(key)
        raw = null
        return true
      }
      const next = JSON.stringify(draft)
      if (!writeStored(key, next)) return false
      raw = next
      return true
    },
  }
}
