'use client'
// The loader: the Folkbranch mark turning whole turns. Its look is in loader-css.ts, one source: the layout puts it inline
// in the head, so the server's first bytes already draw the mark turning; the retry screen, drawn without the app's
// styles, brings it along, and the demo router keeps a copy (demo/router-lib.mjs).
// A plain box turns (transform only) and the artwork inside it stays still, so the browser keeps it moving on its own
// thread while the page loads and lays out a big family. The box is in the server's HTML and React reuses that very node
// when it hydrates, so the turn is never restarted; going is timed by animations too (see LoaderScreen).
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { FIRST, SECOND } from '@/lib/brand'
import { cn } from '@/lib/utils'

import { TURN_MS } from './loader-css'
import { hasProgress, progressDone, progressMark, progressMarkup } from './loader-progress'
export { LOADER_CSS, TURN_MS } from './loader-css'
/** A load quicker than this shows nothing. */
export const SHOW_AFTER_MS = 400
/** Set once the first opening in this browser begins to reveal the chart. */
export const SEEN_KEY = 'folkbranch-loader-seen'

/** The mark, turning. Below about 24 px its hooks run together, so buttons keep their small spinner. */
export function LoaderMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <div className={cn('fb-loader', className)} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <path className="a" d={FIRST} />
        <path className="b" d={SECOND} />
      </svg>
    </div>
  )
}

/** A short wait has no mark. Longer waits name the operation only for screen readers. */
export function Loader({ label, size = 34, className }: { label: string; size?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className={cn('fb-loader-inline fb-wait', className)}>
      <LoaderMark size={size} />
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

/** The mark's fade at the end. Keep in step with .fb-loader-screen's transition (loader-css.ts). */
const FADE_MS = 200
/** A loader that covers the app gives way to it slower, while the mark and its words go first: the one melts into the other. */
const COVER_FADE_MS = 420
/** The cover, by then clear, is taken off the page only once what it uncovered has stopped moving: that costs a frame. */
const COVER_STAYS_MS = 560
/** What is under the cover is made ready for its entrance in this time, so the fade itself costs the page nothing. */
const READY_MS = 120
/** The opening's loader going, once everything is ready: the mark spins up in SPIN_MS (its words go meanwhile), then shrinks to a
 *  point in POINT_MS, spinning on; the chart begins to grow out of that point GROW_EARLY_MS before it has quite gone
 *  (chart-reveal.ts), the cover gives way a frame later in COVER_GO_MS, and stays on the page until the growing is over. */
const SPIN_MS = 400, POINT_MS = 220, GROW_EARLY_MS = 40, WORDS_GO_MS = 200, COVER_GO_MS = 100, FRAME_MS = 17, GROW_STAYS_MS = 1000
/** How far the spinning-up takes the mark beyond its own turn, and on as it shrinks: at the end about 2000 degrees a second,
 *  some 33 a frame at 60 Hz, still seen as turning one way. */
const SPIN_DEG = 400, POINT_DEG = 440
/** The chart begins to grow this long after the mark begins to go. */
const GROW_AT_MS = SPIN_MS + POINT_MS - GROW_EARLY_MS

/**
 * The full-screen mark while a screen has nothing to show yet. With `ready` it fades as it turns,
 * and goes: it is never seen standing still. Only screens without progress wait for a full turn.
 * `first`: remember the first opening in this browser.
 * `cover`: hides what is drawn under it until the mark is done, so the tree does not appear behind a turning mark.
 * `steps`: how far the opening has come, by these steps (components/ui/loader-progress.ts).
 * `onLeaving`: it begins to go in `ms`; returns what calls that off.
 */
export function LoaderScreen({ ready, label, first = false, cover = false, steps, className, onLeaving }: { ready: boolean; label: string; first?: boolean; cover?: boolean; steps?: readonly string[]; className?: string; onLeaving?: (ms: number) => () => void }) {
  const fresh = useSyncExternalStore(noSubscribe, () => first && isFirstVisit(), onServer)
  const box = useRef<HTMLDivElement>(null)
  const since = useRef(0)
  const [leaving, setLeaving] = useState(false)
  const [gone, setGone] = useState(false)
  const fadeMs = cover ? COVER_FADE_MS : FADE_MS
  /** This loader says how far the opening is (loader-progress.ts): its going is the end of the count. */
  const counted = !!steps
  const leavingIn = useEffectEvent((ms: number) => onLeaving?.(ms))
  useEffect(() => { since.current = performance.now() }, [])

  useEffect(() => {
    if (!ready || gone) return
    const leave = () => {
      if (fresh) { try { localStorage.setItem(SEEN_KEY, '1') } catch {} }
      if (counted) progressDone()
      setLeaving(true)
    }
    const mark = box.current?.querySelector('.fb-loader') ?? null
    const turn = turnOf(mark)
    if (!counted && mark && !mark.getAnimations) {
      // An old browser: the next time a turn comes round.
      mark.addEventListener('animationiteration', leave, { once: true })
      return () => mark.removeEventListener('animationiteration', leave)
    }
    // A whole turn since it was first seen (or, with reduced motion, as long as a turn takes); after that, at once.
    const time = turn?.effect?.getComputedTiming()
    const shown = turn ? Number(turn.currentTime ?? 0) - Number(time?.delay ?? 0) : performance.now() - since.current
    // The mark turns on while it fades. The fade is set now and runs on the compositor like the turn itself, so a page busy at
    // that moment can neither hold it back nor make it stutter; `leave` below only keeps the state in step.
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    // The opening's own loader goes into a point, and the chart grows out of it (components/chart-reveal.ts): only now that all is
    // ready the mark spins up, its words go, it shrinks to nothing, and the cover gives way just as the chart begins to grow. All of
    // it is set at once, as animations of transform and opacity: the browser runs them off the page's thread, together.
    const spring = cover && counted && !still
    // The chart has already painted under the cover. Start the exit immediately, even midway through a turn.
    const before = counted ? 0 : Math.max(cover ? READY_MS : 0, TURN_MS - shown - FADE_MS)
    const spin = spring ? box.current?.querySelector('.fb-loader-spin')?.animate?.([
      { transform: 'rotate(0deg)', easing: 'cubic-bezier(.5,0,.75,.5)' },
      { transform: `rotate(${SPIN_DEG}deg)`, offset: SPIN_MS / (SPIN_MS + POINT_MS), easing: 'linear' },
      { transform: `rotate(${SPIN_DEG + POINT_DEG}deg)` },
    ], { duration: SPIN_MS + POINT_MS, delay: before, fill: 'forwards' }) : undefined
    void spin?.ready.then(() => { const at = Number(spin.startTime ?? 0) + before; progressMark('spin', at); progressMark('shrink', at + SPIN_MS) }, () => {})
    const fades = spring ? [
      spin,
      box.current?.querySelector('.fb-loader-size')?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: POINT_MS, delay: before + SPIN_MS, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }),
      ...[...box.current?.querySelectorAll('.fb-progress-host') ?? []].map((el) => el.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: WORDS_GO_MS, delay: before, easing: 'ease-in', fill: 'forwards' })),
      box.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: COVER_GO_MS, delay: before + GROW_AT_MS + FRAME_MS, easing: 'linear', fill: 'both' }),
    ] : [box.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: fadeMs, delay: before, easing: cover ? 'ease-in-out' : 'ease-in', fill: 'forwards' })]
    if (cover && !spring) fades.push(box.current?.querySelector('.fb-loader-body')?.animate?.([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: still ? 'scale(1)' : 'scale(.82)' }], { duration: FADE_MS, delay: before, easing: 'ease-in-out', fill: 'forwards' }))
    const timer = setTimeout(leave, before)
    // The chart begins to grow as the mark has gone into its point.
    const stay = leavingIn(spring ? before + GROW_AT_MS : before)
    return () => { clearTimeout(timer); fades.forEach((f) => f?.cancel()); stay?.() }
  }, [ready, fresh, gone, cover, fadeMs, counted])

  useEffect(() => {
    if (!leaving) return
    const spring = cover && counted && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => { progressMark('gone'); setGone(true) }, spring ? GROW_AT_MS + FRAME_MS + COVER_GO_MS + GROW_STAYS_MS : fadeMs + (cover ? COVER_STAYS_MS : 20))
    return () => clearTimeout(timer)
  }, [leaving, fadeMs, cover, counted])

  if (gone) return null
  return (
    <div ref={box} role="status" aria-busy={!leaving} aria-label={label} data-first={fresh ? '' : undefined}
      className={cn('fb-loader-screen', cover && 'cover', leaving && 'leaving', className)} suppressHydrationWarning>
      <div className="fb-loader-body">
        {/* Boxes of their own for the going (above): the one shrinks to a point, the other spins the mark up; the mark turns inside. */}
        <div className="fb-loader-size"><div className="fb-loader-spin"><LoaderMark size={56} /></div></div>
        {/* Filled in by the page's own script, never drawn again by React: the bar goes on from where it stands. */}
        {steps && hasProgress() && <div className="fb-progress-host" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: progressMarkup(steps, label) }} />}
      </div>
      {/* Before the page's code runs: the first opening in this browser shows the mark at once. */}
      {first && <script dangerouslySetInnerHTML={{ __html: `try{if(!localStorage.getItem(${JSON.stringify(SEEN_KEY)})){var b=document.currentScript.parentNode;b.classList.remove('fb-wait');b.setAttribute('data-first','')}}catch(e){}` }} />}
    </div>
  )
}
