'use client'
// The people on the chart, put on the page a few at a time, and kept there. Drawing forty cards takes a frame that zooming
// cannot spare: while the chart moves, those coming into view arrive nearest first, as many in a frame as the device manages,
// and nobody is drawn plainer until it stands still. Once it stands, the people around the window are put there too, a few
// milliseconds of each frame, until the whole family is (KEPT): whoever has been seen is then there when the zoom comes back
// to them, face and all, instead of being drawn again before one's eyes. The size of the words and badges follows the zoom the
// same way, card by card: one property over all of them made the browser lay out every card in one frame. An edit, a jump and
// the opening show everyone in view at once, as they must.
// Whoever is not on the page yet has a place kept where their card will stand (Seats): the ring and the waiting silhouette of a
// portrait, and two quiet bars for the words, all in one drawing beneath the cards. So a line is never seen to lead to nobody,
// and the card then comes over its own place, the same size, nothing moving.
import { memo, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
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

type Card = (id: string, look: CardLook) => ReactNode
/** Each step changes a few cards; the rest are passed over, so a step costs the same on a family of a thousand. */
const One = memo(function One({ id, look, card }: { id: string; look: CardLook; card: Card }) { return card(id, look) })

type On = ReadonlyMap<string, CardLook>

const RING: Record<Sex, string> = { M: 'var(--male)', F: 'var(--female)', U: 'var(--neutral)' }
const SEXES: Sex[] = ['M', 'F', 'U']
/** One place, as parts of a path: its ring (a circle about the portrait's middle), the head and shoulders in it, the words' bars. */
const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
const figure = (x: number, y: number) => `${ring(x, y - 6, 9)}M${x - 19} ${y + 24}Q${x} ${y + 4} ${x + 19} ${y + 24}A30 30 0 0 1 ${x - 19} ${y + 24}Z`
const bars = (x: number, y: number) => `M${x - 34} ${y + 76}h68v9h-68zM${x - 27} ${y + 94}h54v8h-54z`
const Seats = memo(function Seats({ ids, layout, sexOf }: { ids: string[]; layout: Layout; sexOf: (id: string) => Sex; /** The chart moves, or is being handled: the places stay as they are (one under a card that came meanwhile is hidden by it).
   *  Drawn again, the drawing of all of them is painted again, over the whole chart. */ frozen: boolean }) {
  // A single path spanning the family makes every pan rasterize even the portraits far off screen.
  // Keep every place in the SVG for fast pinches, but let the browser skip whole columns outside the view.
  const columns = new Map<number, string[]>()
  for (const id of ids) {
    const column = Math.floor(layout.cards.get(id)!.x / 2048)
    const list = columns.get(column)
    if (list) list.push(id)
    else columns.set(column, [id])
  }
  const drawColumn = (ids: string[], column: number) => {
    const by = new Map<Sex, string[]>(SEXES.map((s) => [s, []]))
    for (const id of ids) by.get(sexOf(id))!.push(id)
    const all = (draw: (x: number, y: number) => string, list = ids) => list.map((id) => { const c = layout.cards.get(id)!; return draw(c.x, c.y + 34) }).join('')
    return (
      <g key={column}>
        <path className="seat-halo" d={all((x, y) => ring(x, y, 33.75))} fill="none" stroke="#fffdf8" strokeWidth={2.5} />
        {SEXES.map((s) => by.get(s)!.length > 0 && <path key={s} d={all((x, y) => ring(x, y, 31.25), by.get(s))} fill="#e9dfca" style={{ stroke: RING[s] }} strokeWidth={2.5} />)}
        <path className="seat-figure" d={all(figure)} fill="#b09f82" fillOpacity={0.7} />
        <path className="seat-words" d={all((x, y) => bars(x, y - 34))} />
      </g>
    )
  }
  return (
    <svg className="seats" width="1" height="1" aria-hidden="true" data-seats={ids.join(' ')}>
      {Array.from(columns, ([column, list]) => drawColumn(list, column))}
    </svg>
  )
}, (a, b) => (b.frozen && a.layout === b.layout) || (a.layout === b.layout && a.sexOf === b.sexOf && a.ids.length === b.ids.length && a.ids.every((id, i) => id === b.ids[i])))

export function ChartCards({ ids, sexOf, anchor, order, card, layout, turn, gradual, calm, motion }: {
  /** Everyone who may be on the page; while the app opens, those who have come so far. */
  ids: string[]; /** Whose ring a kept place has. */ sexOf: (id: string) => Sex; /** The person an edit is anchored on: there wherever the view is. */ anchor: string | undefined; order: ReadonlyMap<string, number>; card: Card; layout: Layout
  /** Changes when the view has jumped: everyone in it is there at once. */
  turn: number
  /** Off while the app opens: then the opening itself says who comes when (use-opening.ts). */
  gradual: boolean
  /** Nothing else is going on (the app has opened): the people out of view may be put on the page as well. */
  calm: boolean
  motion: ChartMotion
}) {
  const boxOf = (id: string) => cardBox(layout.cards.get(id)!)
  /** Everyone in view, and whoever was on the page: after a jump those in view as the new zoom asks, after an edit as they were. */
  const all = (was?: On, jumped = true): On => {
    const now = lookAt(motion.k()), on = new Map<string, CardLook>()
    for (const id of ids) {
      const old = was?.get(id)
      if (!gradual || id === anchor || (jumped ? motion.inWindow(boxOf(id)) : motion.near(boxOf(id)))) on.set(id, jumped ? now : old ?? now)
      else if (old) on.set(id, old)
    }
    return on
  }
  // `by`: what each card was last drawn with. A light on one family or a chosen person redraws those in view; a few hundred more
  // out of view would take a tenth of a second on a tablet, so they follow a few in a frame.
  const [stage, setStage] = useState(() => { const on = all(); return { on, by: new Map([...on.keys()].map((id) => [id, card])) as ReadonlyMap<string, Card>, card, ids, layout, turn } })
  let { on, by } = stage
  if (stage.layout !== layout || stage.turn !== turn || (!gradual && stage.ids !== ids)) {
    on = all(on, stage.turn !== turn)
    by = new Map([...on.keys()].map((id) => [id, card]))
    setStage({ on, by, card, ids, layout, turn })
  } else if (stage.card !== card) {
    by = new Map([...on.keys()].map((id) => [id, motion.near(boxOf(id)) ? card : by.get(id) ?? card]))
    setStage({ ...stage, by, card })
  }

  const size = useRef(FIRST), last = useRef(0), redraw = useRef(REDRAW_FIRST), redrawing = useRef(false)
  /** Wakes the frames again when the page has been left alone long enough for the rest of the family. */
  const again = useRef<() => void>(undefined), later = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** One frame's worth of what is still to be done, the most wanted first; false when there is nothing. */
  const advance = useEffectEvent((at: number): boolean => {
    // The chart grows out of the loader: nothing is drawn meanwhile (it begins again as the app opens: `calm`).
    if (stillHeld()) { last.current = 0; return false }
    const want = lookAt(motion.k()), moving = motion.moving()
    const took = at - last.current
    if (last.current && took < 200) size.current = took > LONG_MS ? Math.max(FEW, size.current >> 1) : took < SHORT_MS ? Math.min(MANY, size.current + 2) : size.current
    const nearest = (list: string[], n: number) => {
      if (list.length <= n) return list
      const { x, y } = motion.middle()
      const far = (id: string) => { const c = layout.cards.get(id); return c ? Math.hypot(c.x - x, c.y - y) : 0 }
      return list.map((id) => [far(id), id] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, id]) => id)
    }
    const next = new Map(on), fresh = new Map(by), near = ids.filter((id) => motion.near(boxOf(id)))
    redrawing.current = false
    const stale = (list: string[]) => list.filter((id) => on.has(id) && by.get(id) !== card)
    const come = near.filter((id) => { const l = on.get(id); return !l || l.detail < want.detail })
    if (come.length) for (const id of nearest(come, size.current)) next.set(id, want)
    else {
      const turned = near.filter((id) => { const l = on.get(id)!; return resized(l, want, moving) || (!moving && l.detail === CARD_FULL && want.detail < CARD_FULL) })
      const old = turned.length ? [] : stale(near)
      if (old.length) { redrawing.current = !moving; for (const id of nearest(old, moving ? size.current : redraw.current)) fresh.set(id, card) }
      else if (turned.length) { redrawing.current = !moving; for (const id of nearest(turned, moving ? size.current : redraw.current)) next.set(id, want.detail < CARD_FULL ? { ...want, detail: CARD_FACE } : want) }
      else {
        const rest = moving ? [] : stale(ids)
        // The rest of the family is put there only once the page has been left alone: a few cards drawn between two strokes of a zoom
        // are frames the hand feels (a family of six hundred: one frame in five over 20 ms for the first seconds).
        const over = on.size - KEPT, quiet = sinceTouched() >= STILL_MS, spare = !moving && calm && quiet && over < 0 ? ids.filter((id) => !on.has(id)) : []
        if (rest.length) { redrawing.current = !moving; for (const id of nearest(rest, redraw.current)) fresh.set(id, card) }
        else if (spare.length) {
          const look = ids.length > IN_FULL && want.detail === CARD_FULL ? { ...want, detail: CARD_FACE } : want
          for (const id of nearest(spare, Math.min(size.current, -over))) next.set(id, look)
        } else if (over > (moving ? SPARE : 0)) {
          const here = new Set(near), far = [...on.keys()].filter((id) => !here.has(id) && id !== anchor)
          if (!far.length) { last.current = 0; return false }
          const stay = new Set(nearest(far, far.length - Math.min(over, size.current * 2)))
          for (const id of far) if (!stay.has(id)) next.delete(id)
        } else {
          last.current = 0
          if (!quiet && !moving && calm && over < 0 && on.size < ids.length) { clearTimeout(later.current); later.current = setTimeout(() => again.current?.(), STILL_MS - sinceTouched() + 50) }
          return false
        }
      }
    }
    last.current = at
    for (const id of next.keys()) if (!on.has(id)) fresh.set(id, card)
    const began = performance.now()
    flushSync(() => setStage({ on: next, by: fresh, card, ids, layout, turn }))
    const work = performance.now() - began
    if (redrawing.current) redraw.current = work > WORK_MS ? Math.max(REDRAW_MIN, Math.floor(redraw.current * WORK_MS / work)) : Math.min(REDRAW_MAX, redraw.current + 4)
    else if (work > WORK_MS) size.current = Math.max(FEW, Math.floor(size.current * WORK_MS / work))
    return true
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
  }, [ids, layout, turn, gradual, calm, motion, card])

  // In the order of the family, not of their coming: the keyboard walks them in it, and no card is moved about in the page.
  const kept = [...layout.cards.keys()].filter((id) => !on.has(id))
  return <>
    {kept.length > 0 && <Seats ids={kept} layout={layout} sexOf={sexOf} frozen={motion.moving() || sinceTouched() < STILL_MS} />}
    {[...on.keys()].sort((a, b) => order.get(a)! - order.get(b)!).map((id) => <One key={id} id={id} look={on.get(id)!} card={by.get(id) ?? card} />)}
  </>
}
