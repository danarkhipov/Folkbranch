'use client'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { select } from 'd3-selection'
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
import { cardBox, CARD_H, type EdgePos, type Layout } from '@/lib/graph/layout'
import { anchorShift, nextView, touches, type Box } from '@/lib/graph/visible'
import type { TiePos } from '@/lib/graph/ties'
import { contentBounds, fitView, MIN_ZOOM, type Insets } from '@/lib/graph/fit'

/** Smaller than this the names and years stop being readable: a chart that needs less opens at this zoom instead. */
const READABLE_ZOOM = 0.65

/** Below this zoom no name can be read, so captions and hover highlights stop costing anything. */
const FAR_ZOOM = 0.25
/** A little longer than the chart's move, which keeps both ends of it on the page. */
const MOVE_MS = 500
const DROP_STEPS = 5
const DROP_GAP_MS = 70

/** Panning, zooming and fitting, and which part of the chart is on the page because of them. */
export function useChartView(layout: Layout, panelOpen: boolean, leftInset: number, focusId: string | null, ties: TiePos[], onTooBig?: () => void) {
  const canvas = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown>>(null)
  /** Set once the person has panned or zoomed; from then on the view is theirs. */
  const moved = useRef(false)
  const [overview, setOverview] = useState(false)
  const [clipped, setClipped] = useState(false)
  // Only what is in view is on the page; during an animated move, both where it starts and where it ends.
  const [views, setViews] = useState<Box[]>([])
  const kept = useRef<Box | null>(null)
  const transform = useRef({ x: 0, y: 0, k: 1 })
  const dropOld = useRef<ReturnType<typeof setTimeout>>(undefined)
  const nearTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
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
    const { x, y, k } = transform.current
    const next = nextView(kept.current, x, y, k, canvas.current!.clientWidth, canvas.current!.clientHeight)
    if (!next) return
    const old = kept.current
    kept.current = next
    clearTimeout(dropOld.current)
    // The first frame must not come out empty; later ones may wait for the hand to pause.
    if (!old) return setViews([next])
    const moving = world.current!.classList.contains('animate')
    if (moving) {
      setViews([old, next])
      // The part the view leaves goes in a few steps, not at once: taking six hundred cards off the page together holds it for a second.
      const away = (step: number) => {
        if (step >= DROP_STEPS) return setViews([next])
        const f = 1 - step / DROP_STEPS
        setViews([next, old.map((v, i) => v + (next[i] - v) * (1 - f)) as Box])
        dropOld.current = setTimeout(() => away(step + 1), DROP_GAP_MS)
      }
      dropOld.current = setTimeout(() => away(1), MOVE_MS)
    } else setViews([next])
  }

  const apply = (x: number, y: number, k: number) => {
    world.current!.style.transform = `translate(${x}px,${y}px) scale(${k})`
    const w = world.current!, s = canvas.current!.style
    s.setProperty('--tx', `${x}px`)
    s.setProperty('--ty', `${y}px`)
    s.setProperty('--k', String(k))
    // What the zoom level changes about every card (the far view's hidden captions and badges, the stepped label and badge
    // sizes, inherited) restyles and lays out each of them. Coming in from a view of the whole chart, the whole chart is
    // still on the page while the move lasts, so this waits for the move's end, when only the cards in view are left.
    const settle = () => {
      const far = k < FAR_ZOOM
      w.classList.toggle('far', far)
      setOverview(far)
      // Labels stay readable when zoomed out. Stepped and inherited, so a pan never restyles the cards.
      const lbl = String(Math.round(Math.min(1.3, Math.max(1, 1 / k)) * 20) / 20)
      if (s.getPropertyValue('--lbl') !== lbl) s.setProperty('--lbl', lbl)
      // Genogram badges keep about 20 px on the screen down to half the size; stepped, as the labels are.
      const mk = String(Math.round(Math.min(1.7, Math.max(1, 0.95 / k)) * 10) / 10)
      if (s.getPropertyValue('--mk') !== mk) s.setProperty('--mk', mk)
    }
    clearTimeout(nearTimer.current)
    if (k >= FAR_ZOOM && w.classList.contains('far') && w.classList.contains('animate') && w.childElementCount >= 120) nearTimer.current = setTimeout(settle, MOVE_MS + DROP_STEPS * DROP_GAP_MS + 80)
    else settle()
    transform.current = { x, y, k }
    keepInView()
  }

  useLayoutEffect(() => {
    const el = canvas.current!
    const z = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([MIN_ZOOM, 2.4])
      .clickDistance(4)
      .filter((e) => e.type === 'wheel' || (e.type === 'touchstart' && e.touches.length > 1) || (!e.button && !e.target.closest?.('.tools, .link-start, .linkbar') && !(e.type === 'mousedown' && e.target.closest?.('.movable'))))
      .on('zoom', (e) => {
        if (e.sourceEvent) {
          world.current?.classList.remove('animate')
          moved.current = true
          setClipped(false)
        }
        apply(e.transform.x, e.transform.y, e.transform.k)
      })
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
    /** Charges a thing lying over the canvas to the edge it hugs: a tall one to a side, anything else to the top or bottom. */
    const cover = (r: DOMRect, side?: 'right') => {
      const gap = 8
      // The tool rail rides at the right edge of the free area, beside the card's panel, so it is always the right's.
      if (side) return void (out.right = Math.max(out.right, c.right - r.left + gap))
      const midX = (r.left + r.right) / 2 - c.left, midY = (r.top + r.bottom) / 2 - c.top
      // Only the card's panel is a side: the bars lie over the top or the bottom, even when they shrink to a small chip.
      if (r.height > c.height * 0.6) {
        if (midX > c.width / 2) out.right = Math.max(out.right, c.right - r.left + gap)
        else out.left = Math.max(out.left, r.right - c.left + gap)
      } else if (midY > c.height / 2) out.bottom = Math.max(out.bottom, c.bottom - r.top + gap)
      else out.top = Math.max(out.top, r.bottom - c.top + gap)
    }
    for (const sel of ['nav.main-bar', '.bottom-row']) { const r = box(sel); if (r) cover(r) }
    const rail = box('.view-tools:not(.folded)')
    if (rail) cover(rail, 'right')
    if (phone && !box('.bottom-row')) out.bottom = Math.max(out.bottom, 96)
    if (panelOpen) {
      const panel = box('aside.panel')
      if (panel) cover(panel)
      else if (phone) out.bottom = Math.max(out.bottom, el.clientHeight * 0.62)
      else out.right = Math.max(out.right, 492)
    }
    return out
  }

  /** The cards and everything drawn around them: tie curves count, so no line is cut off. */
  const content = () => contentBounds(layout.bounds, ties.map((t) => t.box), 12)

  /** The one way to show the whole chart: all of it, centred in what is free, at whatever zoom that takes. */
  const fit = (animate = true) => {
    const el = canvas.current!
    if (!layout.bounds.w) return go(el.clientWidth / 2, 160, 1, false)
    const r = fitView(content(), { w: el.clientWidth, h: el.clientHeight }, insets())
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
  const onResize = useEffectEvent(() => {
    if (!moved.current) fitStart()
    else keepInView()
  })
  useEffect(() => {
    const ro = new ResizeObserver(() => onResize())
    ro.observe(canvas.current!)
    return () => {
      ro.disconnect()
      clearTimeout(dropOld.current)
      clearTimeout(nearTimer.current)
      clearTimeout(refitTimer.current)
    }
  }, [])

  const shownFamily = useMemo(() => {
    const inView = (box: Box) => views.some((v) => touches(v, box))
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
      cards: new Set([...layout.cards.values()].filter((c) => c.id === keepAnchor || inView(cardBox(c))).map((c) => c.id)),
      /** A move is under way and the part the view leaves is still on the page. */
      settling: views.length > 1,
      edges,
      unions: layout.unions.filter((u) => inView(u.box)),
      families: [...families],
      /** One edge per bar, for hit areas: siblings share the same shared stretch. */
      groupHeads: [...new Map(edges.map((e) => [e.group, e] as const)).values()],
    }
  }, [layout, views, focusId, linkAnchor])
  const shown = useMemo(() => ({ ...shownFamily, ties: ties.filter(({ box, tie }) =>
    (shownFamily.cards.has(tie.aId) || shownFamily.cards.has(tie.bId)) && views.some((v) => touches(v, box)),
  ) }), [shownFamily, views, ties])

  /** A point on the screen in the chart's own coordinates. */
  const toChart = (cx: number, cy: number) => {
    const r = canvas.current!.getBoundingClientRect()
    const { x, y, k } = transform.current
    return { x: (cx - r.left - x) / k, y: (cy - r.top - y) / k }
  }
  const zoomBy = (f: number) => {
    moved.current = true
    world.current!.classList.add('animate')
    select(canvas.current!).call(zoomRef.current!.scaleBy, f)
  }
  const refit = () => {
    moved.current = false
    startAt.current = null
    fit()
  }
  return { canvas, world, clipped, overview, shown, center, zoomBy, refit, toChart, anchorForEdit, zoom: () => transform.current.k, isFar: () => !!world.current?.classList.contains('far') }
}
