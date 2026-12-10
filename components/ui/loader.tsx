'use client'
// The loader: the Folkbranch mark turning whole turns. Its look is in loader-css.ts, one source: the layout puts it inline
// in the head, so the server's first bytes already draw the mark turning; the retry screen, drawn without the app's
// styles, brings it along, and the demo router keeps a copy (demo/router-lib.mjs).
// A plain box turns (transform only) and the artwork inside it stays still, so the browser keeps it moving on its own
// thread while the page loads and lays out a big family. The box is in the server's HTML and React reuses that very node
// when it hydrates, so the turn is never restarted; going is timed by animations too (see LoaderScreen).
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { FIRST, SECOND } from '@/lib/brand'
import { cn } from '@/lib/utils'

import { TURN_MS } from './loader-css'
export { LOADER_CSS, TURN_MS } from './loader-css'
/** A load quicker than this shows nothing. */
export const SHOW_AFTER_MS = 400
/** Set once the first opening in this browser has shown its full turn. */
export const SEEN_KEY = 'folkbranch-loader-seen'

/** The mark, turning. Below about 24 px its hooks run together, so buttons keep their small spinner. */
export function LoaderMark({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <div className={cn('fb-loader', className)} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <path className="a" d={FIRST} />
        <path className="b" d={SECOND} />
      </svg>
    </div>
  )
}

/**
 * A 48 px mark beside a step that takes a while and has no known length, with the words that name the step (or a
 * `label` when there are none). The mark waits 0.4 s before it shows; the words show at once. Counts and percentages
 * stay words: where the app knows how far it is, that says more than any mark.
 */
export function Loader({ children, label, size = 48, className }: { children?: React.ReactNode; label?: string; size?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={children ? undefined : label} className={cn('fb-loader-inline fb-wait', className)}>
      <LoaderMark size={size} />
      {children && <span>{children}</span>}
    </div>
  )
}

let firstVisit: boolean | null = null
/** Whether this browser has never finished a first opening; read once per page, so it stays put while the loader runs. */
function isFirstVisit() {
  if (firstVisit === null) {
    try { firstVisit = !localStorage.getItem(SEEN_KEY) } catch { firstVisit = false }
  }
  return firstVisit
}
const noSubscribe = () => () => {}
const onServer = () => false

/** The animation of the turn (or, with reduced motion, of the fade) running on the mark. */
const turnOf = (mark: Element | null) => mark?.getAnimations?.().find((a) => (a as CSSAnimation).animationName === 'fb-turn') as CSSAnimation | undefined

/**
 * The full-screen mark while a screen has nothing to show yet. With `ready` it ends on a whole turn and goes.
 * `first`: the app's own opening. The first time in this browser the mark shows at once and makes at least one full
 * turn even if the app is ready sooner; after that it waits 0.4 s like the others, so a quick load shows nothing.
 * `cover`: hides what is drawn under it until the mark is done, so the tree does not appear behind a turning mark.
 */
export function LoaderScreen({ ready, label, first = false, cover = false, className }: { ready: boolean; label: string; first?: boolean; cover?: boolean; className?: string }) {
  const fresh = useSyncExternalStore(noSubscribe, () => first && isFirstVisit(), onServer)
  const box = useRef<HTMLDivElement>(null)
  const since = useRef(0)
  const [leaving, setLeaving] = useState(false)
  const [gone, setGone] = useState(false)
  useEffect(() => { since.current = performance.now() }, [])

  useEffect(() => {
    if (!ready || gone) return
    let stop = false
    const leave = () => {
      if (stop) return
      if (fresh) { try { localStorage.setItem(SEEN_KEY, '1') } catch {} }
      setLeaving(true)
    }
    const mark = box.current?.querySelector('.fb-loader') ?? null
    const turn = turnOf(mark)
    const waited = performance.now() - since.current
    if (turn) {
      const at = turn.effect?.getComputedTiming().currentIteration
      // Still in its 0.4 s wait: nothing was shown, so nothing is taken away.
      if (at == null) { setGone(true); return }
      // Ends where the turn it is in ends: at rest, the same as where it started.
      turn.effect?.updateTiming({ iterations: at + 1 })
      // The fade is set now, to begin where the turn ends, and runs on the compositor like the turn: a page busy at that
      // moment cannot make the mark wait at rest or the fade stutter. `leave` below only keeps the state in step.
      const end = turn.effect?.getComputedTiming().endTime
      const rest = typeof end === 'number' && turn.currentTime != null ? Math.max(0, end - Number(turn.currentTime)) : 0
      const fade = box.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: rest, easing: 'ease-out', fill: 'forwards' })
      void turn.finished.then(leave, leave)
      return () => { stop = true; fade?.cancel() }
    }
    if (mark && !mark.getAnimations) {
      // An old browser: the next time a turn comes round.
      mark.addEventListener('animationiteration', leave, { once: true })
      return () => { stop = true; mark.removeEventListener('animationiteration', leave) }
    }
    // Reduced motion, a still mark that fades: a quick load shows nothing; the first opening still holds a moment.
    if (!fresh && waited < SHOW_AFTER_MS) { setGone(true); return }
    const timer = setTimeout(leave, fresh ? Math.max(0, TURN_MS - waited) : 0)
    return () => { stop = true; clearTimeout(timer) }
  }, [ready, fresh, gone])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setGone(true), 220)
    return () => clearTimeout(timer)
  }, [leaving])

  if (gone) return null
  return (
    <div ref={box} role="status" aria-busy={!leaving} aria-label={label} data-first={fresh ? '' : undefined}
      className={cn('fb-loader-screen', !fresh && 'fb-wait', cover && 'cover', leaving && 'leaving', className)} suppressHydrationWarning>
      <LoaderMark size={96} />
      {/* Before the page's code runs: the first opening in this browser shows the mark at once. */}
      {first && <script dangerouslySetInnerHTML={{ __html: `try{if(!localStorage.getItem(${JSON.stringify(SEEN_KEY)})){var b=document.currentScript.parentNode;b.classList.remove('fb-wait');b.setAttribute('data-first','')}}catch(e){}` }} />}
    </div>
  )
}
