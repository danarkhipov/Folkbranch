'use client'
// The windows' files are here before anyone presses for them. Once the first screen is drawn they are fetched in idle
// moments, a couple at a time, the most pressed first (the ranks in the lazyPart calls); what the finger or the pointer is on goes ahead
// of the queue. This is for every visitor, with or without offline preparation (offline-session.ts, which also keeps what
// the windows save files with).
import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { handsOff, idle, watchHands } from '@/lib/hands-off'
import { partsAhead, preloadNamed } from './lazy'

/**
 * How many files are on the way at once. One at a time, each waits out its own round trip and the small ones stand behind a
 * big one (the card's editor); with two, a pressed window still has a third of the line.
 */
const LANES = 2
/** The longest the queue waits for the first screen's pictures, and for the service worker to take over. */
const FIRST_SCREEN_MS = 4000
/** The pause after a file that did not come: from the first figure, doubled for each loss in a row, up to the second. */
const AGAIN_MS = [5000, 120_000] as const

/** Files a press asked for that are still on the way: the line is theirs. */
let pressed = 0

// Even after a quiet 1.5 s the pressed window can still be downloading on a slow connection.
export const waitForWindow = () => document.hidden || pressed > 0 || !!document.querySelector('[data-window-frame], [role="dialog"][data-state="open"]')

type Connection = { saveData?: boolean; effectiveType?: string }
/** Whether this line may be used for what nobody has asked for yet: not when data is being saved, nor on 2G. */
export const spareLine = () => {
  const line = (navigator as Navigator & { connection?: Connection }).connection
  return !line?.saveData && !line?.effectiveType?.endsWith('2g')
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** A press, a hover or the focus on a control that opens a window (`data-warm`, or a person's card) asks for its file at once. */
function watchIntent(signal: AbortSignal) {
  const ask = (e: Event) => {
    if (!(e.target instanceof Element)) return
    const at = e.target.closest<HTMLElement>('[data-warm], .pcard')
    // A press says what is wanted; a passing pointer is not worth data that is being saved.
    if (!at || (e.type !== 'pointerdown' && !spareLine())) return
    pressed++
    void preloadNamed(at.dataset.warm ?? 'card').finally(() => { pressed-- })
  }
  for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, ask, { capture: true, passive: true, signal })
}

/** What the person sees comes first: the faces on screen and the fonts, and the service worker, so it keeps what follows. */
async function firstScreen() {
  const faces = Array.from(document.images).filter((img) => {
    if (img.complete) return false
    const box = img.getBoundingClientRect()
    return box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth
  })
  const worker = navigator.serviceWorker
  await Promise.race([
    Promise.all([
      ...faces.map((img) => img.decode().catch(() => {})),
      document.fonts?.ready,
      worker && !worker.controller ? new Promise((r) => worker.addEventListener('controllerchange', r, { once: true })) : null,
    ]),
    sleep(FIRST_SCREEN_MS),
  ])
}

/**
 * Fetches the windows' files: what is pressed at once, the rest in the background. `skip` names what this person has no use
 * for. `background: false` (the static demo, whose offline copy already brings every file in order of use and in batches)
 * keeps only the press. Returns how to stop it.
 */
export function startWarm(skip: ReadonlySet<string>, { background = true }: { background?: boolean } = {}) {
  const abort = new AbortController()
  watchIntent(abort.signal)
  if (!background || !spareLine()) return () => abort.abort()
  // From here the files are asked for ahead of use: the first-load budget counts what came before (tests/e2e/render.mjs).
  performance.mark('folkbranch-warm')
  // The chart has only just come in, and is about to be moved.
  watchHands()
  // Cut the pauses short: the connection is back, or there is nothing left to do this for.
  const pauses = new Set<() => void>()
  const wake = () => pauses.forEach((end) => end())
  const pause = (ms: number) => new Promise<void>((r) => {
    const end = () => { clearTimeout(timer); pauses.delete(end); r() }
    const timer = setTimeout(end, ms)
    pauses.add(end)
  })
  window.addEventListener('online', wake, { signal: abort.signal })

  /** The next moment nothing else wants the line or the page. */
  const turn = () => handsOff({ wait: () => document.hidden || pressed > 0, stop: () => abort.signal.aborted })
  const tried = new Set<unknown>()
  let lost = false, inARow = 0, busy = 0
  const lane = async () => {
    for (;;) {
      await turn()
      if (abort.signal.aborted) return
      const next = partsAhead().find((p) => !tried.has(p) && !(p.name && skip.has(p.name)))
      if (!next) {
        // A file still on its way may bring more parts along.
        if (busy) { await sleep(150); continue }
        // Those that did not come are asked for again once the rest are here.
        if (!lost) return
        lost = false
        tried.clear()
        continue
      }
      tried.add(next)
      busy++
      try {
        await next.load()
        inARow = 0
      } catch {
        // A poor line or none: waited out, so the rest are not asked for only to fail too.
        lost = true
        await pause(Math.min(AGAIN_MS[1], AGAIN_MS[0] * 2 ** inARow++))
      } finally {
        busy--
      }
    }
  }
  void firstScreen().then(() => { for (let i = 0; i < LANES; i++) void lane() })
  return () => { abort.abort(); wake() }
}

/** What a window reads as it opens, asked for ahead: `queryKey` and `queryFn` are the window's own. */
export interface WindowData { queryKey: QueryKey; queryFn: () => Promise<unknown>; staleTime?: number }

/** How long after a change the windows' data is asked for again: several edits in a row make one request. */
const RE_ASK_MS = 1000

/**
 * The windows' data is here before anyone presses for them, as their files are: a window then opens with its rows, not with
 * grey blocks while the server is asked. Kept until the page goes, and asked for again after a change marks it old while its
 * window is closed, so that a list does not move under the finger a moment after it opens. Without a connection, what no
 * window has shown yet is let go: that window then says it did not load, not what was so some time ago. Returns how to stop.
 */
export function warmData(queries: QueryClient, wanted: readonly WindowData[]) {
  if (!spareLine()) return () => {}
  const get = async (data: WindowData) => {
    await idle()
    await queries.prefetchQuery({ ...data, gcTime: Infinity })
  }
  const later = new Map<string, ReturnType<typeof setTimeout>>()
  const byHash = new Map(wanted.map((data) => [JSON.stringify(data.queryKey), data]))
  const shown = new Set<string>()
  const stop = queries.getQueryCache().subscribe((event) => {
    const hash = JSON.stringify(event.query.queryKey), data = byHash.get(hash)
    if (!data) return
    if (event.type === 'observerAdded') shown.add(hash)
    if (event.type !== 'updated' || event.action.type !== 'invalidate' || event.query.getObserversCount()) return
    clearTimeout(later.get(hash))
    later.set(hash, setTimeout(() => void get(data), RE_ASK_MS))
  })
  const unshown = (act: (data: WindowData) => void) => () => byHash.forEach((data, hash) => { if (!shown.has(hash)) act(data) })
  const lost = unshown((data) => queries.removeQueries({ queryKey: data.queryKey, exact: true }))
  const back = unshown((data) => void get(data))
  window.addEventListener('offline', lost)
  window.addEventListener('online', back)
  void firstScreen().then(async () => { for (const data of wanted) await get(data) })
  return () => { window.removeEventListener('offline', lost); window.removeEventListener('online', back); stop(); later.forEach(clearTimeout); byHash.clear() }
}
