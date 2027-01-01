'use client'
// Notices and undo: every way of undoing ends in one place (components/undo-keys.ts), and the notices are the kit's
// Toast (components/ui/toast.tsx). Split from family-app.tsx.
import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { hideToast, showToast, type ToastAction, type ToastVariant } from '@/components/ui/toast'
import type { LucideIcon } from 'lucide-react'
import { onStorageRefused } from '@/lib/util/stored'
import type { Me, Person } from '@/lib/types'
import { takeBack, undoStep, type UndoEnv } from './undo-keys'
import { useOutbox } from './use-outbox'

type How = boolean | { stay?: boolean; variant?: ToastVariant; icon?: LucideIcon }

export function useNotices({ me, qc, t, edits, lookupsRef }: { me: Me; qc: QueryClient; t: (key: string) => string; edits: boolean; lookupsRef: MutableRefObject<{ byId?: Map<string, Person> } | null> }) {
  const words = useRef(t)
  useEffect(() => { words.current = t })
  const lastToast = useRef<string>(undefined)
  /** `null` hides the last notice. */
  const notify = useCallback((text: string, actions: ToastAction[] = [], how: How = false) => {
    const given = typeof how === 'boolean' ? { stay: how } : how
    // Undo wording is the history's own; a notice that stays was an error, one that offers Undo is an undo notice.
    const variant = given.variant ?? (given.stay ? 'error' : actions.some((x) => x.label === words.current('Undo')) ? 'undo' : 'info')
    if (lastToast.current && !text) return void hideToast(lastToast.current)
    lastToast.current = showToast({ text, actions, variant, icon: given.icon, duration: given.stay ? null : undefined })
  }, [])
  const undoEnv = useRef<UndoEnv>({ me, notify, t, qc })
  useEffect(() => { undoEnv.current = { me, notify, t, qc } })
  const undoEntry = useCallback((id: string, opts?: { summary?: string; redo?: boolean }) => takeBack(undoEnv.current, id, opts), [])
  const undoStepOf = useCallback((redo: boolean) => undoStep(undoEnv.current, redo), [])
  useEffect(() => onStorageRefused(() => notify(words.current('This browser has no room left for what Folkbranch keeps here. What has not reached the server yet stays only while this tab is open.'), [], { stay: true, variant: 'warning' })), [notify])
  useOutbox({ me, edits, qc, t, notify, undoEntry, lookups: lookupsRef })
  return { notify, undoEntry, undoStep: undoStepOf }
}
