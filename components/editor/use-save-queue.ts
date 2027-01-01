'use client'
// The save queue of a page edited alone (lib/save-queue.ts): made once, or taken over from the editor closed before.
import { useState } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { api } from '@/lib/client'
import { hashText } from '@/lib/autosave'
import { createSaveQueue, type SaveState, type takeQueue } from '@/lib/save-queue'
import { qk } from '@/lib/query-keys'
import type { DocHandle } from '@/lib/sync/doc-provider'
import type { Page } from '@/lib/types'
import { bytesOf, KEEPALIVE_BYTES, saveBody } from './save-body'
import type { ShownText } from './use-shown-text'

export interface SaveQueueInput {
  page: Page
  collab?: DocHandle
  waiting: ReturnType<typeof takeQueue>
  userId: string
  text: ShownText
  setStatus: (status: SaveState) => void
  qc: QueryClient
  onChanged: () => void
}

export function useSaveQueue({ page, collab, waiting, userId, text: shown, setStatus, qc, onChanged }: SaveQueueInput) {
  const { read, savedTitleRef } = shown
  // The queue calls `read` later, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [queue] = useState(() => collab ? null : waiting ?? createSaveQueue({
    id: page.id,
    user: userId,
    base: page.updatedAt,
    baseHash: hashText(page.content),
    personId: page.personId,
    read,
    send: async (text, base, ctx) => {
      const body = saveBody(text, base)
      const { updatedAt } = await api<{ updatedAt: number }>(`pages/${page.id}`, { method: 'PATCH', json: body, signal: ctx.signal, keepalive: ctx.keepalive })
      qc.invalidateQueries({ queryKey: qk.history })
      if (text.title !== savedTitleRef.current) { savedTitleRef.current = text.title; onChanged() }
      return updatedAt
    },
    // Small enough to go on after the tab is gone (the browser's limit for such a request).
    keepalive: (text) => bytesOf(JSON.stringify(saveBody(text, null))) < KEEPALIVE_BYTES - 200,
    onState: setStatus,
  }))
  return queue
}
export type PageQueue = ReturnType<typeof useSaveQueue>
