'use client'
// What is open over the chart, held in one place: the side panel, the one window of the main kind (search, settings,
// overview, print, import), the windows that stand over others (a photo, adding a relative, a question), and the tour.
import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { QuickType } from '@/lib/client'
import type { Side } from './chart-bars'
import type { GuideSection } from './feature-guide'
import type { SearchHit } from './person-pickers'
import { ownerSetup } from './app-queries'

export type AppWindow = 'search' | 'settings' | 'overview' | 'print' | 'import'
export type SettingsAt = GuideSection | 'genogram' | undefined
export type Quick = { type: QuickType; to: string; otherParent?: string } | { type: null; to: null; at?: { x: number; rank: number } }
export interface Question { text: string; action: string; note?: string; plain?: boolean; resolve: (v: boolean) => void }

/** Closing a window closes only that one: a late answer from the window before must not take the next one with it. */
export const closed = (which: AppWindow) => (now: AppWindow | null) => (now === which ? null : now)

export function usePanels({ runsServer, browserDemo }: { runsServer: boolean; browserDemo: boolean }) {
  const [side, setSide] = useState<Side>(null)
  const [win, setWin] = useState<AppWindow | null>(null)
  const [settingsAt, setSettingsAt] = useState<SettingsAt>(undefined)
  const [dropped, setDropped] = useState<File[] | null>(null)
  const [searchHit, setSearchHit] = useState<SearchHit | null>(null)
  const [textOpen, setTextOpen] = useState(false)
  const [photo, setPhoto] = useState<{ id: string; list?: string[] } | null>(null)
  const [quick, setQuick] = useState<Quick | null>(null)
  const [question, setQuestion] = useState<Question | null>(null)
  const queries = useQueryClient()

  const open = useCallback((which: AppWindow) => { setSide(null); setWin(which) }, [])
  const close = useCallback((which: AppWindow) => setWin(closed(which)), [])
  const openSettings = useCallback((section?: SettingsAt) => {
    // The first settings page can ask in parallel with its code, even before background preparation.
    if (!section && !browserDemo && runsServer && matchMedia('(min-width: 35rem)').matches) for (const query of ownerSetup) void queries.prefetchQuery(query)
    setSettingsAt(section); open('settings')
  }, [browserDemo, runsServer, queries, open])
  const openSearch = useCallback(() => open('search'), [open])
  /** The import window, with the files already dropped on the chart if any. */
  const openImport = useCallback((files: File[] | null = null) => { setDropped(files); setWin('import') }, [])
  return {
    side, setSide,
    win, setWin, open, close,
    openSearch, openSettings, openImport, settingsAt, dropped,
    searchHit, setSearchHit,
    textOpen, setTextOpen,
    photo, setPhoto,
    quick, setQuick,
    question, setQuestion,
    /** A question that needs an answer before anything goes ahead. `plain`: not a destruction. */
    confirm: useCallback((text: string, action: string, note?: string, plain?: boolean) => new Promise<boolean>((resolve) => setQuestion({ text, action, note, plain, resolve })), []),
  }
}
export type Panels = ReturnType<typeof usePanels>
