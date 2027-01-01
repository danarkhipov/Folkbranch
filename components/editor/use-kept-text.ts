'use client'
// What an earlier opening of this page left behind: a queue still saving, or a draft that never reached the server.
import { useState } from 'react'
import { clearDraft, loadDraft, type Draft } from '@/lib/autosave'
import { takeQueue } from '@/lib/save-queue'
import type { DocHandle } from '@/lib/sync/doc-provider'
import type { Page } from '@/lib/types'

export function useKeptText(page: Page, { canEdit, collab, userId }: { canEdit: boolean; collab?: DocHandle; userId: string }) {
  // The same page closed with text still being saved: its queue is still working, and this editor takes it over.
  const [waiting] = useState(() => (canEdit && !collab ? takeQueue(page.id) : undefined))
  // Text that never reached the server (a crash, a closed tab, a failed save) is offered, never put in silently.
  const [offer, setOffer] = useState<Draft | null>(() => {
    if (!canEdit || waiting || collab) return null
    const kept = loadDraft(page.id, userId)
    if (!kept) return null
    if (kept.title === page.title && JSON.stringify(kept.content) === JSON.stringify(JSON.parse(page.content))) {
      clearDraft(page.id, userId)
      return null
    }
    return kept
  })
  const resumed = waiting?.peek()
  return { waiting, offer, setOffer, resumed }
}
