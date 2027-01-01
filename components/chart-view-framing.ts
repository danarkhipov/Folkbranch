'use client'
// Where the chart can be put: panning and zooming by hand, fitting the whole family, and bringing one person into sight,
// past whatever lies over the chart. Split from chart-view.ts.
import { useEffect, useEffectEvent, useLayoutEffect } from 'react'
import { select } from 'd3-selection'
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom'
import { CARD_H, type Layout } from '@/lib/graph/layout'
import type { TiePos } from '@/lib/graph/ties'
import { AVATAR_CY, AVATAR_R } from '@/lib/graph/metrics'
import { clearOpening, contentBounds, fitView, MIN_ZOOM, type Insets, type Rect } from '@/lib/graph/fit'
import { FAR_ZOOM, type ViewMovement } from './chart-view-movement'

/** Smaller than this the names and years stop being readable: a chart that needs less opens at this zoom instead. */
const READABLE_ZOOM = 0.65

/** The genogram markers drawn beside each person. */
export type Marks = ReadonlyMap<string, readonly unknown[]>

/** A large family starts at its most central card, at a scale where names are readable. */
function openingCrop(layout: Layout, el: HTMLDivElement, free: Insets, bars: Rect[], marks?: Marks) {
  const all = [...layout.cards.values()].map(({ id, x, y }) => ({ x, y, marked: !!marks?.get(id)?.length }))
  const midX = all.reduce((sum, c) => sum + c.x, 0) / all.length, midY = all.reduce((sum, c) => sum + c.y, 0) / all.length
  const distance = (c: { x: number; y: number }) => (c.x - midX) ** 2 + (c.y - midY) ** 2
  const c = all.reduce((best, n) => distance(n) < distance(best) ? n : best)
  const k = READABLE_ZOOM, w = el.clientWidth, h = el.clientHeight
  const x = (w + free.left - free.right) / 2 - c.x * k
  const y = (h + free.top - free.bottom) / 2 - (c.y + CARD_H / 2) * k
  return clearOpening({ x, y, k }, { w, h }, bars, all)
}

export function useViewFraming(movement: ViewMovement, { layout, ties, marks, panelOpen, leftInset, onTooBig }: { layout: Layout; ties: TiePos[]; marks?: Marks; panelOpen: boolean; leftInset: number; onTooBig?: () => void }) {
  const { canvas: canvasRef, world: worldRef, zoomRef, movedRef, setClipped, transformRef, layer, apply } = movement
  useLayoutEffect(() => {
    const el = canvasRef.current!
    const z = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([MIN_ZOOM, 2.4])
      .clickDistance(4)
      .filter((e) => e.type === 'wheel' || (e.type === 'touchstart' && (e.touches.length > 1 || e.target.closest?.('.card-main'))) || (!e.button && !e.target.closest?.('.tools, .link-start, .linkbar, .movable')))
      .on('zoom', (e) => {
        if (e.sourceEvent) {
          worldRef.current?.classList.remove('animate')
          movedRef.current = true
          setClipped(false)
        }
        apply(e.transform.x, e.transform.y, e.transform.k, !!e.sourceEvent)
      })
      // The fingers are off: the chart is painted at its zoom now, not when it is taken to stand a moment later (the old size's
      // tiles, more than a phone has room for zoomed out, stood for those frames with holes in them).
      .on('end', (e) => { if (e.sourceEvent && !worldRef.current?.classList.contains('animate')) layer(false) })
    zoomRef.current = z
    select(el).call(z).on('dblclick.zoom', null)
    return () => { select(el).on('.zoom', null) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (x: number, y: number, k: number, animate = true, quick = false) => {
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    worldRef.current!.classList.toggle('animate', animate && !still)
    worldRef.current!.classList.toggle('fit-move', quick)
    select(canvasRef.current!).call(zoomRef.current!.transform, zoomIdentity.translate(x, y).scale(k))
  }

  /** The room left for one person to be kept in sight: the page less a card's panel (and, on a phone, the bottom bars). */
  const viewport = () => {
    const el = canvasRef.current!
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
  const insets = (bars?: Rect[]): Insets => {
    const el = canvasRef.current!
    const c = el.getBoundingClientRect()
    const phone = window.innerWidth <= 640
    const out: Insets = { left: leftInset, top: 0, right: 0, bottom: 0 }
    const box = (sel: string) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      if (!r || !r.width || !r.height) return null
      bars?.push({ x: r.left - c.left, y: r.top - c.top, w: r.width, h: r.height })
      return r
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
    if (rail && phone) out.top = Math.max(out.top, (box('[data-scope-label]') ?? rail).bottom - c.top + gap)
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
    const el = canvasRef.current!
    if (!layout.bounds.w) return
    const all = fitView(content(), { w: el.clientWidth, h: el.clientHeight }, insets())
    zoomRef.current!.scaleExtent([Math.max(MIN_ZOOM, Math.min(all.k / 2, transformRef.current.k)), 2.4])
  }
  const onGesture = useEffectEvent(floorZoom)
  useEffect(() => {
    const z = zoomRef.current!
    z.on('start', (e) => { if (e.sourceEvent) onGesture() })
    return () => { z.on('start', null) }
  }, [])

  /** The one way to show the whole chart: all of it, centred in what is free, at whatever zoom that takes. */
  const fit = (animate = true) => {
    const el = canvasRef.current!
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
   * readable zoom on the chosen person or the middle of the family. "Show everyone" fits it at any size.
   */
  const opened = (animate = false, readFrom?: string) => {
    const el = canvasRef.current!
    if (!layout.bounds.w) return fit(animate)
    const bars: Rect[] = []
    const free = insets(bars)
    const root = readFrom && layout.cards.get(readFrom)
    const anchor = root ? { x: root.x, y: root.y + CARD_H / 2 } : undefined
    const r = fitView(content(), { w: el.clientWidth, h: el.clientHeight }, free, { minK: READABLE_ZOOM, anchor })
    setClipped(!r.fits)
    if (r.fits || anchor) return go(r.x, r.y, r.k, animate, true)
    const view = openingCrop(layout, el, free, panelOpen || leftInset ? [] : bars, marks)
    go(view.x, view.y, view.k, animate, true)
  }

  /** Moves the canvas only if the person is out of sight, so cards don't run away from the cursor. */
  const center = (id: string, animate = true) => {
    const c = layout.cards.get(id)
    if (!c) return
    const { w, h } = viewport()
    const k = Number(canvasRef.current!.style.getPropertyValue('--k')) || 1
    const tx = parseFloat(canvasRef.current!.style.getPropertyValue('--tx')) || 0
    const ty = parseFloat(canvasRef.current!.style.getPropertyValue('--ty')) || 0
    const sx = tx + c.x * k, sy = ty + (c.y + CARD_H / 2) * k
    const m = 90 * k
    if (sx > leftInset + m && sx < w - m && sy > 70 + m && sy < h - m) return
    const zoom = Math.max(k, 0.6)
    go((leftInset + w) / 2 - c.x * zoom, h / 2 - (c.y + CARD_H / 2) * zoom, zoom, animate)
  }

  return { go, fit, opened, center, floorZoom }
}
export type ViewFraming = ReturnType<typeof useViewFraming>
