'use client'
// Panning, zooming and fitting, and which part of the chart is on the page because of them: the movement
// (chart-view-movement.ts), where it can be put (chart-view-framing.ts) and what it does as the chart changes
// (chart-view-follow.ts), put together.
import { useLayoutEffect, useMemo, useState } from 'react'
import { select } from 'd3-selection'
import { cardBox, type EdgePos, type Layout } from '@/lib/graph/layout'
import { covers, touches, type Box } from '@/lib/graph/visible'
import type { TiePos } from '@/lib/graph/ties'
import { movePaper } from './chart-paper'
import { useViewMovement } from './chart-view-movement'
import { useViewFraming, type Marks } from './chart-view-framing'
import { useViewFollow, WHOLE } from './chart-view-follow'

export { FAR_ZOOM, lineScale, type ChartMotion } from './chart-view-movement'

const EVERYWHERE: Box = [-Infinity, -Infinity, Infinity, Infinity]

/** Panning, zooming and fitting, and which part of the chart is on the page because of them. */
export function useChartView(layout: Layout, pins: Record<string, number>, panelOpen: boolean, leftInset: number, focusId: string | null, ties: TiePos[], onTooBig?: () => void, marks?: Marks) {
  const movement = useViewMovement()
  const framing = useViewFraming(movement, { layout, ties, marks, panelOpen, leftInset, onTooBig })
  const { anchorForEdit, linkAnchor, startAtRef } = useViewFollow(movement, framing, { layout, pins, focusId, ties })
  const { canvas: canvasRef, world: worldRef, paper: paperRef, zoomRef, movedRef, overview, clipped, views, turn, transformRef, sizeRef, motion } = movement
  const { go, fit, center, floorZoom } = framing

  // A pinch usually nests one window in the other. The last one already describes
  // the drawing at rest, so keep its arrays when the gesture ends.
  const current = layout.cards.size <= WHOLE ? EVERYWHERE : views.at(-1)
  const settling = current !== EVERYWHERE && views.length > 1
  const previous = settling && current && !covers(current, views[0]) && !covers(views[0], current) ? views[0] : undefined
  const shownFamily = useMemo(() => {
    const inView = (box: Box) => (!!current && touches(current, box)) || (!!previous && touches(previous, box))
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
      edges,
      unions: layout.unions.filter((u) => inView(u.box)),
      families: [...families],
      /** One edge per bar, for hit areas: siblings share the same shared stretch. */
      groupHeads: [...new Map(edges.map((e) => [e.group, e] as const)).values()],
    }
  }, [layout, current, previous, focusId, linkAnchor])
  const shown = useMemo(() => ({ ...shownFamily, settling, ties: ties.filter(({ box, tie }) =>
    (shownFamily.cards.has(tie.aId) || shownFamily.cards.has(tie.bId)) && shownFamily.inView(box),
  ) }), [shownFamily, settling, ties])

  // Keep the hit areas stable during movement. Only replace them at rest or on a layout change.
  const [pressed, setPressed] = useState(shown)
  if (pressed !== shown && (!shown.settling || pressed.layout !== layout)) setPressed(shown)

  /** A point on the screen in the chart's own coordinates. */
  const toChart = (cx: number, cy: number) => {
    const r = canvasRef.current!.getBoundingClientRect()
    const { x, y, k } = transformRef.current
    return { x: (cx - r.left - x) / k, y: (cy - r.top - y) / k }
  }
  const zoomBy = (f: number) => {
    movedRef.current = true
    worldRef.current!.classList.add('animate')
    floorZoom()
    select(canvasRef.current!).call(zoomRef.current!.scaleBy, f)
  }
  const refit = (readFrom?: string | null) => {
    movedRef.current = false
    startAtRef.current = null
    if (readFrom) framing.opened(true, readFrom)
    else fit()
  }
  /** The paper drawn again where the chart stands, for another pattern. */
  const pattern = layout.style.sheet?.pattern ?? 'dots'
  useLayoutEffect(() => {
    if (sizeRef.current.w) movePaper(paperRef.current!, worldRef.current!, sizeRef.current, transformRef.current)
  }, [pattern, sizeRef, paperRef, worldRef, transformRef])
  const panBy = (dx: number, dy: number) => {
    const { x, y, k } = transformRef.current
    go(x + dx, y + dy, k, false)
  }

  return { canvas: canvasRef, world: worldRef, paper: paperRef, panBy, anchor: focusId ?? linkAnchor?.id, pattern, clipped, overview, hitZoom: movement.hitZoom, shown, pressed, turn, motion, center, zoomBy, refit, toChart, anchorForEdit, zoom: () => transformRef.current.k, isFar: () => !!worldRef.current?.classList.contains('far') }
}
