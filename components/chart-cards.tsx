'use client'
// The people on the chart, put on the page a few at a time, and kept there. Drawing forty cards takes a frame that zooming
// cannot spare: while the chart moves, those coming into view arrive nearest first, as many in a frame as the device manages,
// and nobody is drawn plainer until it stands still. Once it stands, the people around the window are put there too, a few
// milliseconds of each frame, up to a small reserve. Previously seen cards stay longer (KEPT) so a zoom can come back
// to them, face and all, instead of being drawn again before one's eyes. The size of the words and badges follows the zoom the
// same way, card by card: one property over all of them made the browser lay out every card in one frame. An edit, a jump and
// the opening show everyone in view at once, as they must.
// Whoever is not on the page yet has a place kept where their card will stand (Seats): the ring and the waiting silhouette of a
// portrait, and two quiet bars for the words, all in one drawing beneath the cards. So a line is never seen to lead to nobody,
// and the card then comes over its own place, the same size, nothing moving.
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { cardBox, type Layout } from '@/lib/graph/layout'
import { DOT_ZOOM, faceScale } from '@/lib/chart-faces'
import type { Sex } from '@/lib/types'
import { sinceTouched, stillHeld, STILL_MS } from '@/lib/hands-off'
import { CARD_DOT, CARD_FACE, CARD_FULL, type CardDetail } from './graph-parts'
import { FAR_ZOOM, type ChartMotion } from './chart-view'

/** How a card is drawn at a zoom: how much of it, and how large its words (--lbl), its badge (--mk) and, from afar, its face (--face) are. */
export interface CardLook { detail: CardDetail; lbl: number; mk: number; face: number }

const step = (v: number, n: number) => Math.round(v * n) / n
export const lookAt = (k: number): CardLook => ({
  detail: k < DOT_ZOOM ? CARD_DOT : k < FAR_ZOOM ? CARD_FACE : CARD_FULL,
  // Words stay readable when zoomed out; badges keep about 20 px on the screen down to half the size. Stepped.
  lbl: step(Math.min(1.3, Math.max(1, 1 / k)), 20),
  mk: step(Math.min(1.7, Math.max(1, 0.95 / k)), 10),
  face: faceScale(k),
})
/** Whether a card should change size: its words, while the chart moves, only once the difference shows; its face, afar, when it stands. */
const resized = (a: CardLook, b: CardLook, moving: boolean) => a.detail < CARD_FULL && b.detail < CARD_FULL ? !moving && a.face !== b.face
  : a.detail === CARD_FULL && b.detail === CARD_FULL
  && (moving ? Math.abs(a.lbl - b.lbl) > 0.14 || Math.abs(a.mk - b.mk) > 0.29 : a.lbl !== b.lbl || a.mk !== b.mk)

export function redrawLook(l: CardLook, want: CardLook, moving: boolean) {
  // Upgrades arrive in the first batch. Release detail only after the gesture ends,
  // including faces whose scale has already reached its cap before DOT_ZOOM.
  return (!moving && l.detail > want.detail) || resized(l, want, moving) ? want : null
}

/** How many cards are drawn in one frame: the first time, at least, and at most. */
const FIRST = 4, FEW = 2, MANY = 24
/** A frame longer than this says the batch was too large; one as short as this, that there is room for more. */
const LONG_MS = 24, SHORT_MS = 18
/** And what drawing one batch may take of a frame, apart from what the browser then does with it. */
const WORK_MS = 8
/** Cards that only change how they are drawn (not new ones) go this many in a frame, by what drawing them takes and not by how long the frame was:
 *  the browser's own part of a frame is the same for two cards as for fifty, so fewer only meant more such frames (six hundred cards at two
 *  a frame were fifteen seconds of frames of 50 ms after every zoom out). */
const REDRAW_FIRST = 16, REDRAW_MIN = 4, REDRAW_MAX = 64
/** How many people are kept on the page, in view or not. Of a larger family those furthest from the window go, once it stands. */
export const KEPT = 1000
/** How many more a long pan may gather before some go even while it lasts. */
const SPARE = 200
/** Up to this many, those out of view are drawn ready to read; of a larger family, only their faces. */
export const IN_FULL = 120

/** Keep just the next frame in distance order, breaking ties in input order. */
export function closestBatch(ids: string[], limit: number, distance: (id: string) => number) {
  const batch: string[] = [], scores: number[] = []
  if (limit <= 0) return batch
  for (const id of ids) {
    const score = distance(id)
    if (batch.length === limit && score >= scores[limit - 1]) continue
    let i = Math.min(batch.length, limit - 1)
    while (i && scores[i - 1] > score) {
      scores[i] = scores[i - 1]
      batch[i] = batch[i - 1]
      i--
    }
    scores[i] = score
    batch[i] = id
  }
  return batch
}

type Card = (id: string, look: CardLook) => ReactNode
const One = memo(function One({ id, look, card }: { id: string; look: CardLook; card: Card }) { return card(id, look) })
// Reuse the element as well as its content. A frame admitting a few more people
// need not allocate props and reconcile every card already on the page.
const mount = (id: string, look: CardLook, card: Card) => ({ look, card, node: <One key={id} id={id} look={look} card={card} /> })
type On = ReadonlyMap<string, ReturnType<typeof mount>>

const RING: Record<Sex, string> = { M: 'var(--male)', F: 'var(--female)', U: 'var(--neutral)' }
const SEXES: Sex[] = ['M', 'F', 'U']
/** One place, as parts of a path: its ring (a circle about the portrait's middle), the head and shoulders in it, the words' bars. */
const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
const figure = (x: number, y: number) => `${ring(x, y - 6, 9)}M${x - 19} ${y + 24}Q${x} ${y + 4} ${x + 19} ${y + 24}A30 30 0 0 1 ${x - 19} ${y + 24}Z`
const bars = (x: number, y: number) => `M${x - 34} ${y + 76}h68v9h-68zM${x - 27} ${y + 94}h54v8h-54z`
type Places = { ids: string[]; layout: Layout; sexOf: (id: string) => Sex; tiny: boolean }
const samePlaces = (a: Places, b: Places) => a.tiny === b.tiny && a.layout === b.layout && a.sexOf === b.sexOf
  && a.ids.length === b.ids.length && a.ids.every((id, i) => id === b.ids[i])

// Admitting a handful of cards must not regenerate path strings for thousands of other places.
const SeatColumn = memo(function SeatColumn({ ids, layout, sexOf, tiny }: Places) {
  const by = new Map<Sex, string[]>(SEXES.map((s) => [s, []]))
  for (const id of ids) by.get(sexOf(id))!.push(id)
  const all = (draw: (x: number, y: number) => string, list = ids) => list.map((id) => { const c = layout.cards.get(id)!; return draw(c.x, c.y + 34) }).join('')
  // At dot scale a round line cap has the same diameter as the solid ring.
  // Skip the hidden heads, captions and halos for the entire column.
  if (tiny) return SEXES.map((s) => by.get(s)!.length > 0 && <path key={s} d={all((x, y) => `M${x} ${y}h0`, by.get(s))} fill="none" stroke={RING[s]} strokeWidth={102.5} strokeLinecap="round" />)
  return (
    <g>
      <path className="seat-halo" d={all((x, y) => ring(x, y, 33.75))} fill="none" stroke="#fffdf8" strokeWidth={2.5} />
      {SEXES.map((s) => by.get(s)!.length > 0 && <path className="seat-ring" key={s} d={all((x, y) => ring(x, y, 31.25), by.get(s))} fill="#e9dfca" style={{ color: RING[s] }} stroke="currentColor" strokeWidth={2.5} />)}
      <path className="seat-figure" d={all(figure)} fill="#b09f82" fillOpacity={0.7} />
      <path className="seat-words" d={all((x, y) => bars(x, y - 34))} />
    </g>
  )
}, samePlaces)

const Seats = memo(function Seats({ ids, layout, sexOf, tiny }: Places & { region?: ReadonlySet<string>; /** The chart moves, or is being handled: the places stay as they are (one under a card that came meanwhile is hidden by it).
   *  Drawn again, the drawing of all of them is painted again, over the whole chart. */ frozen: boolean }) {
  // A single path spanning the family makes every pan rasterize even the portraits far off screen.
  // Keep every place in the SVG for fast pinches, but let the browser skip whole columns outside the view.
  const columns = new Map<number, string[]>()
  for (const id of ids) {
    const column = Math.floor(layout.cards.get(id)!.x / (tiny ? 16384 : 2048))
    const list = columns.get(column)
    if (list) list.push(id)
    else columns.set(column, [id])
  }
  return (
    <svg className="seats" width="1" height="1" aria-hidden="true" data-seats={ids.join(' ')}>
      {Array.from(columns, ([column, list]) => <SeatColumn key={column} ids={list} layout={layout} sexOf={sexOf} tiny={tiny} />)}
    </svg>
  )
}, (a, b) => (b.frozen && a.tiny === b.tiny && a.layout === b.layout && a.region === b.region) || samePlaces(a, b))

export const ChartCards = memo(function ChartCards({ ids, region, sexOf, anchor, orderedIds, card, layout, turn, gradual, calm, motion }: {
  /** The same overscanned area as the links. A small family keeps all its places. */
  region?: ReadonlySet<string>
  /** Everyone who may be on the page; while the app opens, those who have come so far. */
  ids: string[]; /** Whose ring a kept place has. */ sexOf: (id: string) => Sex; /** The person an edit is anchored on: there wherever the view is. */ anchor: string | undefined; orderedIds: readonly string[]; card: Card; layout: Layout
  /** Changes when the view has jumped: everyone in it is there at once. */
  turn: number
  /** Off while the app opens: then the opening itself says who comes when (use-opening.ts). */
  gradual: boolean
  /** Nothing else is going on (the app has opened): the people out of view may be put on the page as well. */
  calm: boolean
  motion: ChartMotion
}) {
  const nearby = useMemo(() => region ? orderedIds.filter((id) => region.has(id)) : orderedIds, [region, orderedIds])
  const boxOf = (id: string) => cardBox(layout.cards.get(id)!)
  /** Everyone in view, and whoever was on the page: after a jump those in view as the new zoom asks, after an edit as they were. */
  const all = (was?: On, jumped = true): On => {
    const now = lookAt(motion.k()), on = new Map<string, ReturnType<typeof mount>>()
    for (const id of ids) {
      const old = was?.get(id)
      const here = !gradual || id === anchor || (jumped ? motion.inWindow(boxOf(id)) : motion.near(boxOf(id)))
      if (!here && !old) continue
      const look = jumped && here ? now : old?.look ?? now
      on.set(id, old?.look === look && old.card === card ? old : mount(id, look, card))
    }
    return on
  }
  const [stage, setStage] = useState(() => ({ on: all(), card, ids, layout, turn }))
  let { on } = stage
  if (stage.layout !== layout || stage.turn !== turn || (!gradual && stage.ids !== ids)) {
    on = all(on, stage.turn !== turn)
    setStage({ on, card, ids, layout, turn })
  } else if (stage.card !== card) {
    // Apply highlights in view now. Those outside follow a few per frame.
    const fresh = new Map(on)
    for (const [id, old] of on) if (motion.near(boxOf(id))) fresh.set(id, mount(id, old.look, card))
    on = fresh
    setStage({ ...stage, on, card })
  }

  const size = useRef(FIRST), last = useRef(0), redraw = useRef(REDRAW_FIRST), redrawing = useRef(false)
  const deep = useRef(false)
  /** Wakes the frames again when the page has been left alone long enough for the rest of the family. */
  const again = useRef<() => void>(undefined), later = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** One frame's worth of what is still to be done, the most wanted first; false when there is nothing. */
  const advance = useEffectEvent((at: number): boolean => {
    // The chart grows out of the loader: nothing is drawn meanwhile (it begins again as the app opens: `calm`).
    if (stillHeld()) { last.current = 0; return false }
    const want = lookAt(motion.k()), moving = motion.moving()
    const wide = want.detail === CARD_DOT && nearby.length > KEPT
    const quiet = !moving && sinceTouched() >= STILL_MS
    if (wide || quiet) deep.current = wide
    // At dot scale the single SVG already marks every new seat. Keep existing
    // cards through a reversal and admit the remaining buttons at rest.
    if (moving && ids.length > KEPT && want.detail === CARD_DOT) { last.current = 0; return false }
    const took = at - last.current
    if (last.current && took < 200) size.current = took > LONG_MS ? Math.max(FEW, size.current >> 1) : took < SHORT_MS ? Math.min(MANY, size.current + 2) : size.current
    const nearest = (list: string[], n: number, direction = 1) => {
      if (list.length <= n) return list
      const { x, y } = motion.middle()
      const far = (id: string) => { const c = layout.cards.get(id); return c ? (c.x - x) ** 2 + (c.y - y) ** 2 : 0 }
      return closestBatch(list, n, (id) => direction * far(id))
    }
    // Gather a frame before copying the map. A wake during motion often changes nothing.
    let draw: string[] = [], refresh: string[] = [], remove: string[] = [], look = want
    // At the widest zoom the spare margin alone may contain thousands of
    // people. Their SVG dots are already drawn. Only mount buttons in view.
    const near = nearby.filter((id) => moving || (wide && !on.has(id)) ? motion.inWindow(boxOf(id)) : motion.near(boxOf(id)))
    redrawing.current = false
    const stale = (list: string[]) => list.filter((id) => { const item = on.get(id); return item && item.card !== card })
    const come = near.filter((id) => { const item = on.get(id); return !item || item.look.detail < want.detail })
    if (come.length) {
      // Dot buttons add no portraits or text. Size their batches by the work
      // of mounting them, even on displays already taking >24 ms per frame.
      redrawing.current = wide && !moving
      draw = nearest(come, redrawing.current ? redraw.current : size.current)
    } else {
      const turned = near.filter((id) => redrawLook(on.get(id)!.look, want, moving))
      const old = turned.length ? [] : stale(near)
      if (old.length) { redrawing.current = !moving; refresh = nearest(old, moving ? size.current : redraw.current) }
      else if (turned.length) { redrawing.current = !moving; draw = nearest(turned, moving ? size.current : redraw.current) }
      else {
        const rest = moving ? [] : stale(ids)
        // The rest of the family is put there only once the page has been left alone: a few cards drawn between two strokes of a zoom
        // are frames the hand feels (a family of six hundred: one frame in five over 20 ms for the first seconds).
        const over = on.size - KEPT
        // Preload a whole overview only if it fits the cache. Everyone nearby is admitted above regardless of size.
        const idleRoom = Math.min(ids.length, motion.k() <= 0.1 && ids.length <= KEPT ? KEPT : IN_FULL * 1.5) - on.size
        const spare = !moving && calm && quiet && idleRoom > 0 ? ids.filter((id) => !on.has(id)) : []
        if (rest.length) { redrawing.current = !moving; refresh = nearest(rest, redraw.current) }
        else if (spare.length) {
          look = ids.length > IN_FULL && want.detail === CARD_FULL ? { ...want, detail: CARD_FACE } : want
          draw = nearest(spare, Math.min(size.current, idleRoom))
        } else {
          // Keep a deep overview for a quick reversal. Fall back to the normal
          // cache when the hand stops, even if no more gestures arrive.
          if (over > (quiet ? 0 : deep.current ? 2 * KEPT : SPARE)) {
            const here = new Set(near)
            const far = [...on.keys()].filter((id) => !here.has(id) && id !== anchor)
            remove = nearest(far, Math.min(over, size.current * 2), -1)
          }
          if (!remove.length) {
            last.current = 0
            if (!quiet && !moving && calm && (idleRoom > 0 || over > 0)) { clearTimeout(later.current); later.current = setTimeout(() => again.current?.(), STILL_MS - sinceTouched() + 50) }
            return false
          }
        }
      }
    }
    last.current = at
    const next = new Map(on)
    for (const id of draw) next.set(id, mount(id, look, card))
    for (const id of refresh) next.set(id, mount(id, on.get(id)!.look, card))
    for (const id of remove) next.delete(id)
    const began = performance.now()
    flushSync(() => setStage({ on: next, card, ids, layout, turn }))
    const work = performance.now() - began
    if (redrawing.current) redraw.current = work > WORK_MS ? Math.max(REDRAW_MIN, Math.floor(redraw.current * WORK_MS / work)) : Math.min(REDRAW_MAX, redraw.current + 4)
    else if (work > WORK_MS) size.current = Math.max(FEW, Math.floor(size.current * WORK_MS / work))
    // After a deep overview upgrade the nearest faces once per motion wake.
    // Leave intervening frames for the gesture. Settling wakes the full queue.
    return !moving || on.size <= KEPT
  })
  useEffect(() => {
    if (!gradual) return
    let frame = 0
    const run = (at: number) => { frame = advance(at) ? requestAnimationFrame(run) : 0 }
    const wake = () => { frame ||= requestAnimationFrame(run) }
    again.current = wake
    wake()
    const stop = motion.onWake(wake)
    return () => { cancelAnimationFrame(frame); clearTimeout(later.current); again.current = undefined; stop() }
  }, [ids, nearby, layout, turn, gradual, calm, motion, card])

  // In the order of the family, not of their coming: the keyboard walks them in it, and no card is moved about in the page.
  // GraphCanvas already sorted the entire layout in keyboard order. Keep that order
  // while the loader is still admitting just the first screen of cards.
  const shown = orderedIds.filter((id) => on.has(id))
  const kept = nearby.filter((id) => !on.has(id))
  return <>
    {kept.length > 0 && <Seats ids={kept} region={region} layout={layout} sexOf={sexOf} tiny={!!region && motion.k() < DOT_ZOOM} frozen={motion.moving() || sinceTouched() < STILL_MS} />}
    {shown.map((id) => on.get(id)!.node)}
  </>
})
