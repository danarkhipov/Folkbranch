'use client'
// The opening, and what is fetched ahead once the first screen stands. Split from family-app.tsx.
import { useCallback, useEffect, useState } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { api } from '@/lib/client'
import { handsOff } from '@/lib/hands-off'
import { qk } from '@/lib/query-keys'
import { startOrderWorker } from '@/lib/graph/order-ahead'
import { readyToReveal, revealChart } from './chart-reveal'
import { preloadNamed } from './lazy'
import { spareLine, startWarm, waitForWindow, warmData } from './warm-windows'
import { ownerSetup } from './app-queries'

/** How long the loader waits at most for the faces in sight once the chart is drawn: the chart grows with them (chart-reveal.ts); past this, over their silhouettes. */
const FACES_MS = 8000

/** Where the opening stands. */
export function useLoading() {
  const [drawn, setDrawn] = useState(false)
  // The chart's people are all here (the map has its own mark while it opens).
  const [chartHere, setChartHere] = useState(false)
  const onChartHere = useCallback(() => setChartHere(true), [])
  // The loader is off the screen and the chart has come in. What is fetched ahead waits for that: it must cost neither a frame.
  const [opened, setOpened] = useState(false)
  const reveal = useCallback((ms: number) => revealChart(ms, () => setOpened(true)), [])
  return { drawn, setDrawn, chartHere, onChartHere, opened, reveal }
}

export function useRevealWhenHere({ loading: { drawn, setDrawn, chartHere }, all, mapOn }: { loading: ReturnType<typeof useLoading>; all: boolean; mapOn: boolean }) {
  useEffect(() => {
    if (!all || drawn || !(chartHere || mapOn)) return
    const stop = new AbortController()
    // The faces come under the loader too, so they are not seen to arrive one by one over a chart that stands already.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => void readyToReveal(FACES_MS, stop.signal).then(() => { if (!stop.signal.aborted) setDrawn(true) })) })
    return () => { stop.abort(); cancelAnimationFrame(frame) }
  }, [all, drawn, chartHere, mapOn, setDrawn])
}

export function useWarmAhead({ drawn, opened, mapOn, aiOn, edits, browserDemo, signedIn, runsServer, lang, queries }: {
  drawn: boolean; opened: boolean; mapOn: boolean; aiOn: boolean; edits: boolean; browserDemo: boolean; signedIn: boolean; runsServer: boolean
  lang: string; queries: QueryClient
}) {
  // The order worker's script comes beside the archive, so it is there when the archive is.
  useEffect(() => { if (!mapOn) startOrderWorker() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Once the first screen is drawn a press or a hover on what opens a window asks for its file at once, and once the loader has
  // gone every window's file is fetched ahead (what this person cannot open is left out; components/warm-windows.ts).
  // Not a file of its own: asked for at this moment on a slow line, it waited behind every face on the screen.
  useEffect(() => {
    return drawn ? startWarm(new Set([...(aiOn ? [] : ['assistant']), ...(edits ? [] : ['add', 'import', 'merge', 'tie'])]), { background: opened && !browserDemo }) : undefined
  }, [drawn, opened, aiOn, edits, browserDemo])
  // The other main view should not wait behind the editor or a service worker. The demo
  // serves its own files but needs the same imports to have run before the first switch.
  useEffect(() => {
    if (!opened || mapOn || !spareLine()) return
    let stopped = false
    void handsOff({ wait: waitForWindow, stop: () => stopped }).then(() => {
      // The layer picker has its own entry chunk. Warm it with the map so
      // both work on the very first switch, even if the connection drops.
      if (!stopped && spareLine() && navigator.onLine) void preloadNamed('map')
    })
    return () => { stopped = true }
  }, [opened, mapOn])
  // And what History, Review and Settings read as they open (the demo answers from this browser and needs none of it).
  useEffect(() => {
    if (!opened || browserDemo || !signedIn) return
    const read = (queryKey: readonly string[], path: string) => ({ queryKey, queryFn: () => api(path) })
    return warmData(queries, [
      // The places of a life, read by every card: without them its lines grew under the reader.
      read(qk.places, 'places'), read(qk.chronicleSwitches, 'chronicle/switches'), read(qk.repositories, 'repositories'),
      read(qk.history, 'history'),
      ...(edits ? [read(qk.gaps, 'gaps')] : []),
      ...(runsServer ? ownerSetup : []),
    ])
  }, [opened, browserDemo, signedIn, edits, runsServer, queries])
  // Prepare authenticated tabs after the first paint, on desktop and touch devices.
  useEffect(() => {
    if (!opened || browserDemo || !signedIn) return
    // Absent over plain HTTP: there is nothing to wait for then (components/offline-session.ts).
    const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null
    const connection = (navigator as Navigator & { connection?: EventTarget }).connection
    const warm = () => {
      if (!navigator.onLine || (worker && !worker.controller)) return
      // Changing networks or leaving Data Saver need not fire an online event.
      if (!spareLine()) {
        connection?.addEventListener?.('change', warm)
        return
      }
      connection?.removeEventListener?.('change', warm)
      void import('./offline-session').then(m => m.prepareSession(lang as never)).catch(() => {})
    }
    const timer = setTimeout(warm, 3000)
    window.addEventListener('online', warm)
    worker?.addEventListener('controllerchange', warm)
    return () => {
      clearTimeout(timer)
      connection?.removeEventListener?.('change', warm)
      window.removeEventListener('online', warm)
      worker?.removeEventListener('controllerchange', warm)
    }
  }, [opened, browserDemo, signedIn, lang])
}
