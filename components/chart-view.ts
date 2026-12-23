'use client'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { select } from 'd3-selection'
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
import { cardBox, CARD_H, type EdgePos, type Layout } from '@/lib/graph/layout'
import { anchorShift, nextView, touches, type Box } from '@/lib/graph/visible'
import type { TiePos } from '@/lib/graph/ties'
import { movePaper } from './chart-paper'
import { chartFaces } from '@/lib/chart-faces'
import { AVATAR_CY, AVATAR_R } from '@/lib/graph/metrics'
import { contentBounds, fitView, MIN_ZOOM, type Insets } from '@/lib/graph/fit'

/** Smaller than this the names and years stop being readable: a chart that needs less opens at this zoom instead. */
const READABLE_ZOOM = 0.65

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
/** A family no larger than this is on the page whole, its lines too: a zoom or a pan then draws nothing anew. */
const WHOLE = 120
const EVERYWHERE: Box = [-Infinity, -Infinity, Infinity, Infinity]

/** Taper a 1.5px line to 1px on screen, keeping some weight at mid zoom. Cap compensation when even faces become dots. */
export const lineScale = (k: number) => Math.max(1, Math.min(6, 1 / k, Math.max(0.5 / k + 0.6, 2 / (3 * k))))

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

/** Panning, zooming and fitting, and which part of the chart is on the page because of them. */
export function useChartView(layout: Layout, pins: Record<string, number>, panelOpen: boolean, leftInset: number, focusId: string | null, ties: TiePos[], onTooBig?: () => void) {
  const canvas = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown>>(null)
  /** Set once the person has panned or zoomed; from then on the view is theirs. */
  const moved = useRef(false)
  const [overview, setOverview] = useState(false)
  const [clipped, setClipped] = useState(false)
  // The lines: only those in view are on the page; while the chart moves, those it is leaving as well. The people stay
  // (chart-cards.tsx). `turn` counts the jumps, where everyone in view is drawn at once.
  const [{ boxes: views, turn }, setViews] = useState<{ boxes: Box[]; turn: number }>({ boxes: [], turn: 0 })
  const kept = useRef<Box | null>(null)
  const transform = useRef({ x: 0, y: 0, k: 1 })
  /** The family is on the page whole (WHOLE); kept for the zoom's handler, which is made once. */
  const whole = useRef(false)
  /** The window's size, kept: reading it each frame would make the browser lay the page out each frame. */
  const size = useRef({ w: 0, h: 0 })
  const moving = useRef(false)
  const woken = useRef(0)
  const thick = useRef(0)
  const restTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [waiting] = useState(() => new Set<() => void>())
  const [motion] = useState<ChartMotion>(() => ({
    k: () => transform.current.k,
    moving: () => moving.current,
    middle: () => { const { x, y, k } = transform.current, { w, h } = size.current; return { x: (w / 2 - x) / k, y: (h / 2 - y) / k } },
    inWindow: (box) => { const { x, y, k } = transform.current, { w, h } = size.current; return touches([-x / k, -y / k, (w - x) / k, (h - y) / k], box) },
    near: (box) => !!kept.current && touches(kept.current, box),
    onWake: (fn) => { waiting.add(fn); return () => { waiting.delete(fn) } },
  }))
  const previousPins = useRef(pins)
  const previousLayout = useRef<Layout | null>(null)
  const opening = useRef(false)
  const [linkAnchor, setLinkAnchor] = useState<{ id: string } | null>(null)

  /** The next relayout after a link write uses its source if no card is open. */
  const anchorForEdit = (id: string) => {
    // An edit is the person's own act: from now on the opening view is not refitted under it (the card would jump), only anchored.
    opening.current = false
    const pending = { id }
    setLinkAnchor(pending)
    return () => setLinkAnchor((current) => current === pending ? null : current)
  }

  const keepInView = () => {
    const { x, y, k } = transform.current, { w, h } = size.current
    const old = kept.current, next = nextView(old, x, y, k, w, h, moving.current)
    if (!next) return
    kept.current = next
    if (moving.current) waiting.forEach((fn) => fn())
    if (whole.current && moving.current) return
    if (old && moving.current) setViews((now) => ({ boxes: [old, next], turn: now.turn }))
    else setViews((now) => ({ boxes: [next], turn: now.turn + 1 }))
  }

  const look = () => chartFaces().look({ ...transform.current, ...size.current, dpr: window.devicePixelRatio || 1 }, moving.current)

  /** The lines' width for this zoom; while the chart moves, only once the difference shows, for each step draws them all anew. */
  const thicken = () => {
    const ln = lineScale(transform.current.k), was = thick.current
    if (ln === was || (was && moving.current && Math.max(ln / was, was / ln) < 1.4)) return
    thick.current = ln
    // Not on what takes the press: hundreds of unseen strokes would be restyled with it.
    for (const el of world.current!.querySelectorAll<SVGElement>(':scope > .links, :scope > .hits > .dots')) el.style.setProperty('--ln', String(ln))
  }

  /** The chart stands: what the zoom level changes about every card, and what went out of view, are seen to now. */
  const rest = () => {
    if (!canvas.current) return
    const was = moving.current
    moving.current = false
    layer(false)
    const far = transform.current.k < FAR_ZOOM
    world.current!.classList.toggle('far', far)
    setOverview(far)
    thicken()
    if (was && kept.current) {
      const { x, y, k } = transform.current, { w, h } = size.current
      const box = nextView(kept.current, x, y, k, w, h) ?? kept.current
      kept.current = box
      if (!whole.current) setViews((now) => (now.boxes.length === 1 && now.boxes[0] === box ? now : { boxes: [box], turn: now.turn }))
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
    const before = transform.current.k
    if (!size.current.w) size.current = { w: canvas.current!.clientWidth, h: canvas.current!.clientHeight }
    movePaper(paper.current!, w, size.current, { x, y, k })
    w.style.transform = `translate(${x}px,${y}px) scale(${k})`
    s.setProperty('--tx', `${x}px`)
    s.setProperty('--ty', `${y}px`)
    s.setProperty('--k', String(k))
    transform.current = { x, y, k }
    const animated = w.classList.contains('animate')
    clearTimeout(restTimer.current)
    if (!byHand && !animated) {
      moving.current = false
      rest()
      keepInView()
      return
    }
    moving.current = true
    layer(true)
    restTimer.current = setTimeout(rest, animated ? MOVE_MS : REST_MS)
    keepInView()
    look()
    if (k !== before) thicken()
    if (k !== before && performance.now() - woken.current > WAKE_MS) { woken.current = performance.now(); waiting.forEach((fn) => fn()) }
  }

  useLayoutEffect(() => {
    const el = canvas.current!
    const z = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([MIN_ZOOM, 2.4])
      .clickDistance(4)
      .filter((e) => e.type === 'wheel' || (e.type === 'touchstart' && (e.touches.length > 1 || e.target.closest?.('.card-main'))) || (!e.button && !e.target.closest?.('.tools, .link-start, .linkbar, .movable')))
      .on('zoom', (e) => {
        if (e.sourceEvent) {
          world.current?.classList.remove('animate')
          moved.current = true
          setClipped(false)
        }
        apply(e.transform.x, e.transform.y, e.transform.k, !!e.sourceEvent)
      })
      // The fingers are off: the chart is painted at its zoom now, not when it is taken to stand a moment later (the old size's
      // tiles, more than a phone has room for zoomed out, stood for those frames with holes in them).
      .on('end', (e) => { if (e.sourceEvent && !world.current?.classList.contains('animate')) layer(false) })
    zoomRef.current = z
    select(el).call(z).on('dblclick.zoom', null)
    return () => { select(el).on('.zoom', null) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (x: number, y: number, k: number, animate = true, quick = false) => {
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    world.current!.classList.toggle('animate', animate && !still)
    world.current!.classList.toggle('fit-move', quick)
    select(canvas.current!).call(zoomRef.current!.transform, zoomIdentity.translate(x, y).scale(k))
  }

  /** The room left for one person to be kept in sight: the page less a card's panel (and, on a phone, the bottom bars). */
  const viewport = () => {
    const el = canvas.current!
    // On a phone two bars lie over the bottom of the chart, and people belong above them.
    // The chart hears of an opening card a render after the card itself, so the card on the page counts too.
    const panelEl = document.querySelector('.panel')
    if (!panelOpen && !panelEl) return { w: el.clientWidth, h: el.clientHeight - (window.innerWidth <= 640 ? 96 : 0) }
    // The editor is a sheet at the bottom on phones, and a side panel elsewhere, as wide or tall as the person dragged it.
    const panel = panelEl?.getBoundingClientRect()
    if (window.innerWidth <= 640) return { w: el.clientWidth, h: el.clientHeight - (panel?.height ?? el.clientHeight * 0.62) - 8 }
    return { w: el.clientWidth - (panel?.width ?? 480) - 12, h: el.clientHeight }
  }

  /** What lies over the canvas, in px from its edges: the top bar, the bottom row, the corner tools, the card's panel. */
  const insets = (): Insets => {
    const el = canvas.current!
    const c = el.getBoundingClientRect()
    const phone = window.innerWidth <= 640
    const out: Insets = { left: leftInset, top: 0, right: 0, bottom: 0 }
    const box = (sel: string) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r && r.width > 0 && r.height > 0 ? r : null
    }
    const gap = 8
    for (const sel of ['nav.main-bar', '.bottom-row']) {
      const r = box(sel)
      if (!r) continue
      if ((r.top + r.bottom) / 2 > c.top + c.height / 2) out.bottom = Math.max(out.bottom, c.bottom - r.top + gap)
      else out.top = Math.max(out.top, r.bottom - c.top + gap)
    }
    const rail = box('.view-tools:not(.folded)')
    // Phone controls occupy the top edge in both card states.
    if (rail && phone) out.top = Math.max(out.top, rail.bottom - c.top + gap)
    else if (rail) out.right = Math.max(out.right, c.right - rail.left + gap)
    if (panelOpen) {
      const panel = box('aside.panel')
      // A tall phone sheet still covers the bottom, even when it fills most of the canvas.
      if (phone) out.bottom = Math.max(out.bottom, panel ? c.bottom - panel.top + gap : el.clientHeight * 0.62)
      else out.right = Math.max(out.right, panel ? c.right - panel.left + gap : 492)
    }
    return out
  }

  /** The cards and everything drawn around them: tie curves count, so no line is cut off. */
  const content = () => contentBounds(layout.bounds, ties.map((t) => t.box), 12)

  /**
   * Pinching, scrolling and the minus button stop at half the zoom that shows everyone (MIN_ZOOM is for very large families):
   * below that a chart is a speck on a grey field. A view already further out is not pulled back.
   */
  const floorZoom = () => {
    const el = canvas.current!
    if (!layout.bounds.w) return
    const all = fitView(content(), { w: el.clientWidth, h: el.clientHeight }, insets())
    zoomRef.current!.scaleExtent([Math.max(MIN_ZOOM, Math.min(all.k / 2, transform.current.k)), 2.4])
  }
  const onGesture = useEffectEvent(floorZoom)
  useEffect(() => {
    const z = zoomRef.current!
    z.on('start', (e) => { if (e.sourceEvent) onGesture() })
    return () => { z.on('start', null) }
  }, [])

  /** The one way to show the whole chart: all of it, centred in what is free, at whatever zoom that takes. */
  const fit = (animate = true) => {
    const el = canvas.current!
    if (!layout.bounds.w) return go(el.clientWidth / 2, 160, 1, false)
    const bounds = content()
    const r = fitView(bounds, { w: el.clientWidth, h: el.clientHeight }, insets())
    // In the overview captions disappear. Keep the scale and centre the visible faces and ties.
    if (r.k < FAR_ZOOM) {
      let bottom = bounds.y
      for (const card of layout.cards.values()) bottom = Math.max(bottom, card.y + AVATAR_CY + AVATAR_R)
      for (const tie of ties) bottom = Math.max(bottom, tie.box[3])
      r.y += (bounds.y + bounds.h - 12 - bottom) * r.k / 2
    }
    setClipped(!r.fits)
    if (!r.fits) onTooBig?.()
    go(r.x, r.y, r.k, animate, true)
  }

  /**
   * The view the chart opens with: the whole chart when it is readable that way; a chart too big for the screen opens at a
   * readable zoom on the person nearest the middle of the family, not on an empty corner, and says it is wider than the
   * screen. "Show everyone" (fit) is what shows all of it at any size.
   */
  const opened = (animate = false) => {
    const el = canvas.current!
    if (!layout.bounds.w) return fit(animate)
    const free = insets()
    const r = fitView(content(), { w: el.clientWidth, h: el.clientHeight }, free, { minK: READABLE_ZOOM })
    if (r.fits) { setClipped(false); return go(r.x, r.y, r.k, animate, true) }
    setClipped(true)
    const all = [...layout.cards.values()]
    const midX = all.reduce((sum, c) => sum + c.x, 0) / all.length, midY = all.reduce((sum, c) => sum + c.y, 0) / all.length
    const c = all.reduce((best, n) => (Math.hypot(n.x - midX, n.y - midY) < Math.hypot(best.x - midX, best.y - midY) ? n : best))
    const k = READABLE_ZOOM
    const cx = free.left + (el.clientWidth - free.left - free.right) / 2, cy = free.top + (el.clientHeight - free.top - free.bottom) / 2
    go(cx - c.x * k, cy - (c.y + CARD_H / 2) * k, k, animate, true)
  }

  /** Moves the canvas only if the person is out of sight, so cards don't run away from the cursor. */
  const center = (id: string, animate = true) => {
    const c = layout.cards.get(id)
    if (!c) return
    const { w, h } = viewport()
    const k = Number(canvas.current!.style.getPropertyValue('--k')) || 1
    const tx = parseFloat(canvas.current!.style.getPropertyValue('--tx')) || 0
    const ty = parseFloat(canvas.current!.style.getPropertyValue('--ty')) || 0
    const sx = tx + c.x * k, sy = ty + (c.y + CARD_H / 2) * k
    const m = 90 * k
    if (sx > leftInset + m && sx < w - m && sy > 70 + m && sy < h - m) return
    const zoom = Math.max(k, 0.6)
    go((leftInset + w) / 2 - c.x * zoom, h / 2 - (c.y + CARD_H / 2) * zoom, zoom, animate)
  }

  // A link to a person (?p=) opens with that person in sight, above the card's sheet on a phone, and keeps them in
  // sight when the window settles its size; the whole family is one tap away (fit).
  const startAt = useRef(focusId)
  const fitStart = (animate = false) => {
    opened(animate)
    if (startAt.current && layout.cards.has(startAt.current)) center(startAt.current, false)
  }
  const fitted = useRef(false)
  const refitTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const refitOpening = useEffectEvent(() => { if (opening.current && !moved.current) fitStart() })
  useLayoutEffect(() => {
    const previous = previousLayout.current
    if (previous === layout) return
    whole.current = layout.cards.size <= WHOLE
    previousLayout.current = layout
    const id = focusId ?? linkAnchor?.id
    // Consume the fallback and update the view in the same frame as the new layout.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (linkAnchor) setLinkAnchor(null)
    if (!fitted.current) {
      if (!layout.cards.size) return
      fitted.current = true
      fitStart()
      // The bars, the tool rail and the relationship lines arrive after the chart: for a few seconds the opening view is
      // fitted again from what is there now (see below), until someone moves the chart.
      opening.current = true
      refitTimer.current = setTimeout(() => { opening.current = false }, 4000)
      return
    }
    // A drag changes coordinates on a stationary sheet. Anchoring the focused person here
    // would pan the world by exactly the opposite distance, cancelling the visible move.
    const old = previousPins.current
    previousPins.current = pins
    if (old !== pins && (Object.keys(old).length !== Object.keys(pins).length || Object.keys(old).some((key) => old[key] !== pins[key]))) {
      opening.current = false
      const el = world.current
      if (el) {
        el.dataset.placing = ''
        requestAnimationFrame(() => requestAnimationFrame(() => delete el.dataset.placing))
      }
      return
    }
    const before = id ? previous?.cards.get(id) : undefined
    const after = id ? layout.cards.get(id) : undefined
    if (!before || !after) return
    // The chart was changed (a person added, a link made): it is no longer only opening. Fitting it again now would move the
    // very card the change is anchored on, however soon after the page opened the change came.
    opening.current = false
    const { x, y, k } = transform.current
    const delta = anchorShift(before, after, k)
    // The world and the cards use the same easing and duration: the two moves cancel on the anchor.
    if (delta.x || delta.y) go(x + delta.x, y + delta.y, k)
  }, [layout]) // eslint-disable-line react-hooks/exhaustive-deps

  // While the chart is still in its opening view, what arrives late (relationship lines, the bars) refits it.
  useEffect(() => {
    if (!opening.current || moved.current) return
    const id = requestAnimationFrame(() => refitOpening())
    return () => cancelAnimationFrame(id)
  }, [ties])
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => refitOpening()))
    const late = setTimeout(() => refitOpening(), 600)
    return () => { cancelAnimationFrame(id); clearTimeout(late) }
  }, [])

  // Only a change of the window's size refits automatically, and only until someone pans or zooms.
  // Editing the chart keeps its zoom and does not move the person it is anchored on.
  const sized = useRef('')
  const onResize = useEffectEvent(() => {
    // The on-screen keyboard is not a new size of the window: the view stays as it is until it goes, and after it too.
    if ('keyboard' in document.documentElement.dataset) return
    size.current = { w: canvas.current!.clientWidth, h: canvas.current!.clientHeight }
    const now = `${size.current.w}x${size.current.h}`
    if (now === sized.current) return
    sized.current = now
    if (!moved.current) fitStart()
    // The same view in a window of another size: the paper is cut to it, and more of the chart may be in sight.
    else { movePaper(paper.current!, world.current!, size.current, transform.current); keepInView(); look() }
  })
  useEffect(() => {
    const ro = new ResizeObserver(() => onResize())
    ro.observe(canvas.current!)
    return () => {
      ro.disconnect()
      clearTimeout(restTimer.current)
      clearTimeout(refitTimer.current)
    }
  }, [])

  const shownFamily = useMemo(() => {
    const held = layout.cards.size <= WHOLE ? [EVERYWHERE] : views
    const inView = (box: Box) => held.some((v) => touches(v, box))
    // A large relayout can move the anchor outside the old bounds. Keep its DOM node through
    // that commit so its position transition starts together with the view's compensation.
    const keepAnchor = focusId ?? linkAnchor?.id
    const edges = layout.edges.filter((e) => inView(e.box))
    const families = new Map<string, EdgePos[]>()
    for (const e of edges) {
      const list = families.get(e.familyKey)
      if (list) list.push(e)
      else families.set(e.familyKey, [e])
    }
    return {
      layout,
      inView,
      cards: new Set([...layout.cards.values()].filter((c) => c.id === keepAnchor || inView(cardBox(c))).map((c) => c.id)),
      /** A move is under way and the part the view leaves is still on the page. */
      settling: held.length > 1,
      edges,
      unions: layout.unions.filter((u) => inView(u.box)),
      families: [...families],
      /** One edge per bar, for hit areas: siblings share the same shared stretch. */
      groupHeads: [...new Map(edges.map((e) => [e.group, e] as const)).values()],
    }
  }, [layout, views, focusId, linkAnchor])
  const shown = useMemo(() => ({ ...shownFamily, ties: ties.filter(({ box, tie }) =>
    (shownFamily.cards.has(tie.aId) || shownFamily.cards.has(tie.bId)) && shownFamily.inView(box),
  ) }), [shownFamily, ties])

  /** A point on the screen in the chart's own coordinates. */
  const toChart = (cx: number, cy: number) => {
    const r = canvas.current!.getBoundingClientRect()
    const { x, y, k } = transform.current
    return { x: (cx - r.left - x) / k, y: (cy - r.top - y) / k }
  }
  const zoomBy = (f: number) => {
    moved.current = true
    world.current!.classList.add('animate')
    floorZoom()
    select(canvas.current!).call(zoomRef.current!.scaleBy, f)
  }
  const refit = () => {
    moved.current = false
    startAt.current = null
    fit()
  }
  /** The paper drawn again where the chart stands, for another pattern. */
  const repaper = () => { if (size.current.w) movePaper(paper.current!, world.current!, size.current, transform.current) }
  const panBy = (dx: number, dy: number) => {
    const { x, y, k } = transform.current
    go(x + dx, y + dy, k, false)
  }

  return { canvas, world, paper, panBy, anchor: focusId ?? linkAnchor?.id, repaper, clipped, overview, shown, turn, motion, center, zoomBy, refit, toChart, anchorForEdit, zoom: () => transform.current.k, isFar: () => !!world.current?.classList.contains('far') }
}
