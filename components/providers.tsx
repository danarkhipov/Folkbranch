'use client'
import { useEffect, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Hints } from '@/components/ui/hints'
import { ToastHost } from '@/components/ui/toast'
import { TooltipProvider } from '@/components/ui/tooltip'
import { watchPictures } from '@/lib/image-retry'
import { watchVersion } from '@/lib/sync/version'

export function Providers({ children, browserDemo = false }: { children: React.ReactNode; browserDemo?: boolean }) {
  // The demo's queries and writes talk to the local SQLite worker even in airplane mode.
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      // A local answer does not get better by being asked again.
      queries: { staleTime: 15_000, refetchOnWindowFocus: false, networkMode: browserDemo ? 'always' : 'online', ...(browserDemo ? { retry: false } : {}) },
      mutations: { networkMode: browserDemo ? 'always' : 'online' },
    },
  }))
  // Programmatic focus (including focus restored by a menu) can inherit
  // :focus-visible from the last text field even after a pointer press.
  useEffect(() => {
    const root = document.documentElement
    const pointer = () => { root.dataset.pointerFocus = '' }
    const keyboard = (event: KeyboardEvent) => {
      if (['Tab', 'Enter', ' ', 'Escape', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key) || event.key.startsWith('Arrow')) delete root.dataset.pointerFocus
    }
    document.addEventListener('pointerdown', pointer, true)
    document.addEventListener('keydown', keyboard, true)
    return () => {
      document.removeEventListener('pointerdown', pointer, true)
      document.removeEventListener('keydown', keyboard, true)
      delete root.dataset.pointerFocus
    }
  }, [])
  // Everyone, readers and visitors by a link included, learns that the server was updated (who edits, through the outbox too).
  useEffect(() => { if (!browserDemo) watchVersion() }, [browserDemo])
  // Pictures lost on a bad line come back without a reload.
  useEffect(() => watchPictures({ document, window }), [])
  // A trackpad pinch arrives as ctrl+wheel. Over the canvas it zooms the chart; anywhere else, or at
  // the chart's zoom limit, the browser would magnify the whole page and push the interface off screen.
  useEffect(() => {
    const stop = (e: Event) => { if (!(e instanceof WheelEvent) || e.ctrlKey) e.preventDefault() }
    document.addEventListener('wheel', stop, { passive: false })
    document.addEventListener('gesturestart', stop)
    return () => {
      document.removeEventListener('wheel', stop)
      document.removeEventListener('gesturestart', stop)
    }
  }, [])
  // Spellcheck is off for the whole page (names, places and notes are not prose: a red squiggle under every one is noise). Long
  // free text turns it on for itself: the page editor's text does here, the long text boxes with the attribute.
  useEffect(() => {
    const on = (e: FocusEvent) => { const el = e.target; if (el instanceof HTMLElement && el.matches('.bn-editor') && !el.hasAttribute('spellcheck')) el.setAttribute('spellcheck', 'true') }
    document.addEventListener('focusin', on)
    return () => document.removeEventListener('focusin', on)
  }, [])
  // Not while developing: a kept copy of a file that keeps changing only confuses.
  useEffect(() => {
    if (!browserDemo && process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [browserDemo])
  return <QueryClientProvider client={client}><TooltipProvider>{children}<Hints /><ToastHost /></TooltipProvider></QueryClientProvider>
}
