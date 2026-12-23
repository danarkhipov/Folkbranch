'use client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, matchesGraph } from './client'
import { sawServer } from './sync/version'

export interface Present { id: string; name: string; focusId: string | null }

/** What a change elsewhere can touch. An open page's text is read again too: its editor never replaces what is typed in it, and settles the rest by itself. */
const FRESH = ['page', 'graph', 'history', 'gaps', 'pages', 'media', 'proposals', 'views', 'stories', 'story-requests', 'chronicle', 'chronicle-shape', 'marker-kinds', 'genogram', 'chart-look']
const RETRY_MS = 2000
const MAX_RETRY_MS = 60_000
const SPREAD_MS = 3000
/** How long a page closed for the account's share of lines waits before it asks again. */
const BYE_MS = 30_000
/** The server speaks at least every 25 seconds. Silence this long means a line that died without saying so: a laptop waking up, a changed network. */
const SILENCE_MS = 70_000
const CHECK_MS = 15_000

let connected = false
const listeners = new Set<() => void>()
/** Whether the line to the server is open right now. */
export function setLiveConnected(value: boolean) {
  if (connected === value) return
  connected = value
  listeners.forEach((l) => l())
}
export const isLiveConnected = () => connected
export function subscribeLive(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
export function useLiveConnected() {
  return useSyncExternalStore(subscribeLive, isLiveConnected, () => false)
}

/** Keeps this page in step with the others, and closes the line while the tab is hidden. */
export function useLive(focusId: string | null, enabled = true) {
  const qc = useQueryClient()
  const [present, setPresent] = useState<Present[]>([])
  const client = useRef<string | null>(null)
  const focus = useRef(focusId)

  useEffect(() => {
    if (!enabled) return
    let source: EventSource | null = null
    let again: ReturnType<typeof setTimeout> | undefined
    let wait = RETRY_MS
    let returning = false
    let heard = 0
    const refresh = (tag?: string) => FRESH.forEach((k) => {
      // A write between the initial GET and the stream opening must still trigger a refresh.
      if (k === 'graph' && matchesGraph(qc.getQueryData([k]), tag)) return
      qc.invalidateQueries({ queryKey: [k] })
    })
    const open = () => {
      if (source || document.hidden) return
      source = new EventSource('/api/events')
      heard = Date.now()
      const alive = () => { heard = Date.now() }
      source.addEventListener('ping', alive)
      source.addEventListener('hello', (e) => {
        alive()
        const hello = JSON.parse((e as MessageEvent).data)
        client.current = hello.id
        wait = RETRY_MS
        setLiveConnected(true)
        // Whatever changed before this line opened was not announced here. After a restart all pages ask at once, so they spread out.
        setTimeout(refresh, returning ? Math.random() * SPREAD_MS : 0, returning ? undefined : hello.graphTag)
        returning = true
        if (focus.current) api('presence', { json: { client: client.current, focusId: focus.current } }).catch(() => {})
      })
      source.addEventListener('change', () => { alive(); refresh() })
      // Which server answers: after a deploy (or a rollback) the reconnected line says so.
      source.addEventListener('version', (e) => { alive(); try { sawServer(JSON.parse((e as MessageEvent).data)) } catch {} })
      // This account has too many pages open: the oldest is closed. It does not fight for the place; it comes back after a while, or when its tab is shown again.
      source.addEventListener('bye', () => {
        source?.close()
        source = null
        client.current = null
        setLiveConnected(false)
        clearTimeout(again)
        again = setTimeout(open, BYE_MS * (1 + Math.random()))
      })
      source.addEventListener('presence', (e) => { alive(); setPresent(JSON.parse((e as MessageEvent).data)) })
      // The browser retries a dropped line by itself, but gives up for good on an error page, such as during a deploy.
      source.onerror = () => {
        setLiveConnected(false)
        if (source?.readyState !== EventSource.CLOSED) return
        source = null
        client.current = null
        again = setTimeout(open, wait * (0.5 + Math.random()))
        wait = Math.min(wait * 2, MAX_RETRY_MS)
      }
    }
    const close = () => {
      clearTimeout(again)
      source?.close()
      source = null
      client.current = null
      setLiveConnected(false)
    }
    const onVisibility = () => {
      if (document.hidden) return close()
      // Only this page is coming back, so it need not wait its turn.
      returning = false
      open()
    }
    open()
    document.addEventListener('visibilitychange', onVisibility)
    const watch = setInterval(() => {
      if (source && Date.now() - heard > SILENCE_MS) {
        close()
        open()
      }
    }, CHECK_MS)
    return () => {
      clearInterval(watch)
      document.removeEventListener('visibilitychange', onVisibility)
      close()
    }
  }, [qc, enabled])

  useEffect(() => {
    focus.current = focusId
    if (client.current) api('presence', { json: { client: client.current, focusId } }).catch(() => {})
  }, [focusId])

  return present
}
