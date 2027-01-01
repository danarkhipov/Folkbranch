'use client'
// The chart's movement: its position and zoom, and what a move changes on the page while it happens and once it stands.
// Split from chart-view.ts.
import { useRef, useState } from 'react'
import { chartFaces, DOT_ZOOM } from '@/lib/chart-faces'
import { nextView, touches, type Box } from '@/lib/graph/visible'
import { movePaper } from './chart-paper'
import type { ZoomBehavior } from 'd3-zoom'

/** Below this zoom no name can be read, so captions and hover highlights stop costing anything. */
export const FAR_ZOOM = 0.25
/** A little longer than the chart's move, which keeps both ends of it on the page. */
const MOVE_MS = 500
/** The chart stands still when nothing has moved it for this long: only then is the work done that a moving hand would feel. */
const REST_MS = 160
/** Safari keeps the chart off a layer of its own (globals.css): a layer there redrew the whole chart at every step of a zoom. */
const SAFARI = typeof CSS !== 'undefined' && CSS.supports('font', '-apple-system-body')
const coarsePointer = typeof window === 'undefined' ? undefined : window.matchMedia?.('(pointer: coarse)')
/** While it moves, the cards are told of a change of zoom (their words' size follows it) at most this often. */
const WAKE_MS = 150

/** Taper a 1.5px line to 1px on screen, keeping some weight at mid zoom. Cap compensation when even faces become dots. */
export const lineScale = (k: number) => Math.max(1, Math.min(6, 1 / k, Math.max(0.5 / k + 0.6, 2 / (3 * k))))

/** Below 12/40, even the narrowest .line-hit has reached its CSS maximum.
 *  Keep the inherited property stable across both SVG trees throughout the overview. */
export const hitScale = (k: number) => Math.round(Math.max(0.3, Math.min(2, k)) * 100) / 100

/** What the cards (chart-cards.tsx) read of the movement, at the moment they need it. */
export interface ChartMotion {
  k: () => number
  moving: () => boolean
  /** The middle of the window, in the chart's coordinates. */
  middle: () => { x: number; y: number }
  /** Whether a box of the chart is in the window, or (`near`) in what is kept ready around it. */
  inWindow: (box: Box) => boolean
  near: (box: Box) => boolean
  /** Called when the chart comes to rest, and now and then while the zoom changes. */
  onWake: (fn: () => void) => () => void
}

export function useViewMovement() {
  const canvas = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown>>(null)
  /** Set once the person has panned or zoomed; from then on the view is theirs. */
  const movedRef = useRef(false)
  const [overview, setOverview] = useState(false)
  const [hitZoom, setHitZoom] = useState(1)
  const [clipped, setClipped] = useState(false)
  // The lines: only those in view are on the page; while the chart moves, those it is leaving as well. The people stay
  // (chart-cards.tsx). `turn` counts the jumps, where everyone in view is drawn at once.
  const [{ boxes: views, turn }, setViews] = useState<{ boxes: Box[]; turn: number }>({ boxes: [], turn: 0 })
  const keptRef = useRef<Box | null>(null)
  const transformRef = useRef({ x: 0, y: 0, k: 1 })
  /** The family is on the page whole (WHOLE); kept for the zoom's handler, which is made once. */
  const wholeRef = useRef(false)
  /** The window's size, kept: reading it each frame would make the browser lay the page out each frame. */
  const sizeRef = useRef({ w: 0, h: 0 })
  const movingRef = useRef(false)
  const woken = useRef(0)
  const thick = useRef(0)
  const restTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [waiting] = useState(() => new Set<() => void>())
  const [motion] = useState<ChartMotion>(() => ({
    k: () => transformRef.current.k,
    moving: () => movingRef.current,
    middle: () => { const { x, y, k } = transformRef.current, { w, h } = sizeRef.current; return { x: (w / 2 - x) / k, y: (h / 2 - y) / k } },
    inWindow: (box) => { const { x, y, k } = transformRef.current, { w, h } = sizeRef.current; return touches([-x / k, -y / k, (w - x) / k, (h - y) / k], box) },
    near: (box) => !!keptRef.current && touches(keptRef.current, box),
    onWake: (fn) => { waiting.add(fn); return () => { waiting.delete(fn) } },
  }))
  const keepInView = (pinch = false) => {
    const { x, y, k } = transformRef.current, { w, h } = sizeRef.current
    const old = keptRef.current, next = nextView(old, x, y, k, w, h, pinch ? 'pinch' : movingRef.current)
    if (!next) return
    keptRef.current = next
    if (movingRef.current) waiting.forEach((fn) => fn())
    if (wholeRef.current && movingRef.current) return
    if (old && movingRef.current) setViews((now) => ({ boxes: [old, next], turn: now.turn }))
    else setViews((now) => ({ boxes: [next], turn: now.turn + 1 }))
  }

  const look = () => chartFaces().look({ ...transformRef.current, ...sizeRef.current, dpr: window.devicePixelRatio || 1 }, movingRef.current)

  /** The lines' width for this zoom; while the chart moves, only once the difference shows, for each step draws them all anew. */
  const thicken = () => {
    const ln = lineScale(transformRef.current.k), was = thick.current
    if (ln === was || (was && movingRef.current && Math.max(ln / was, was / ln) < (world.current!.classList.contains('large') ? 2 : 1.4))) return
    thick.current = ln
    // Not on what takes the press: hundreds of unseen strokes would be restyled with it.
    world.current!.querySelector<SVGElement>(':scope > .links')!.style.setProperty('--ln', String(ln))
    // Dots stop growing long before the strokes reach their maximum width.
    if (Math.min(ln, 1.7) !== Math.min(was, 1.7)) {
      world.current!.querySelector<SVGElement>(':scope > .hits > .dots')!.style.setProperty('--ln', String(Math.min(ln, 1.7)))
    }
  }

  /** The chart stands: what the zoom level changes about every card, and what went out of view, are seen to now. */
  const rest = () => {
    if (!canvas.current) return
    const was = movingRef.current
    movingRef.current = false
    layer(false)
    const far = transformRef.current.k < FAR_ZOOM
    world.current!.classList.toggle('far', far)
    world.current!.toggleAttribute('data-tiny', transformRef.current.k < DOT_ZOOM)
    setOverview(far)
    thicken()
    // Commit the new stroke width with the new targets. Updating the old SVG
    // first restyles thousands of transparent paths about to leave the window.
    setHitZoom(hitScale(transformRef.current.k))
    if (was && keptRef.current) {
      const { x, y, k } = transformRef.current, { w, h } = sizeRef.current
      const box = nextView(keptRef.current, x, y, k, w, h) ?? keptRef.current
      keptRef.current = box
      if (!wholeRef.current) setViews((now) => (now.boxes.length === 1 && now.boxes[0] === box ? now : { boxes: [box], turn: now.turn }))
    }
    look()
    waiting.forEach((fn) => fn())
  }

  /** The chart a layer of its own while it moves (globals.css, .world): moved by the compositor then, painted at its zoom when it stands.
   *  On touch screens, promoting and dropping the entire chart on every pinch or pan replaces its tiles twice.
   *  Leave it at its actual scale throughout, as for a large family and in Safari. */
  const layer = (on: boolean) => {
    const w = world.current
    if (!w || w.classList.contains('large') || SAFARI || coarsePointer?.matches) return
    const want = on ? 'transform' : ''
    if (w.style.willChange !== want) w.style.willChange = want
  }

  const apply = (x: number, y: number, k: number, byHand: boolean) => {
    const w = world.current!, s = canvas.current!.style
    const before = transformRef.current.k
    if (!sizeRef.current.w) sizeRef.current = { w: canvas.current!.clientWidth, h: canvas.current!.clientHeight }
    movePaper(paper.current!, w, sizeRef.current, { x, y, k })
    w.style.transform = `translate(${x}px,${y}px) scale(${k})`
    // Keep the cards themselves mounted through a reversal. A name is only a
    // couple of pixels high here, but its glass and shadows still cost a full paint.
    if ((before < 0.18) !== (k < 0.18)) w.toggleAttribute('data-distant', k < 0.18)
    s.setProperty('--tx', `${x}px`)
    s.setProperty('--ty', `${y}px`)
    s.setProperty('--k', String(k))
    transformRef.current = { x, y, k }
    const animated = w.classList.contains('animate')
    clearTimeout(restTimerRef.current)
    if (!byHand && !animated) {
      movingRef.current = false
      rest()
      keepInView()
      return
    }
    movingRef.current = true
    layer(true)
    restTimerRef.current = setTimeout(rest, animated ? MOVE_MS : REST_MS)
    keepInView(byHand && !animated && k > before && w.classList.contains('large'))
    look()
    if (k !== before) thicken()
    if (k !== before && performance.now() - woken.current > WAKE_MS) { woken.current = performance.now(); waiting.forEach((fn) => fn()) }
  }

  return { canvas, world, paper, zoomRef, movedRef, overview, hitZoom, clipped, setClipped, views, turn, keptRef, transformRef, wholeRef, sizeRef, movingRef, restTimerRef, motion, keepInView, look, layer, apply }
}
export type ViewMovement = ReturnType<typeof useViewMovement>
