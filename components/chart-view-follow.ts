'use client'
// What the view does as the chart changes under it: how it opens, what it stays anchored on through an edit, and what a
// change of the window's size does. Split from chart-view.ts.
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { Layout } from '@/lib/graph/layout'
import { anchorShift } from '@/lib/graph/visible'
import type { TiePos } from '@/lib/graph/ties'
import { movePaper } from './chart-paper'
import type { ViewMovement } from './chart-view-movement'
import type { ViewFraming } from './chart-view-framing'

/** A family no larger than this is on the page whole, its lines too: a zoom or a pan then draws nothing anew. */
export const WHOLE = 120

export function useViewFollow(movement: ViewMovement, framing: ViewFraming, { layout, pins, focusId, ties }: { layout: Layout; pins: Record<string, number>; focusId: string | null; ties: TiePos[] }) {
  const { canvas: canvasRef, world: worldRef, paper: paperRef, movedRef, transformRef, wholeRef, sizeRef, restTimerRef, keepInView, look } = movement
  const { go, opened, center } = framing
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

  // A link to a person (?p=) opens with that person in sight, above the card's sheet on a phone, and keeps them in
  // sight when the window settles its size; the whole family is one tap away (fit).
  const startAtRef = useRef(focusId)
  const fitStart = (animate = false) => {
    opened(animate)
    if (startAtRef.current && layout.cards.has(startAtRef.current)) center(startAtRef.current, false)
  }
  const fitted = useRef(false)
  const refitTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const refitOpening = useEffectEvent(() => { if (opening.current && !movedRef.current) fitStart() })
  useLayoutEffect(() => {
    const previous = previousLayout.current
    if (previous === layout) return
    wholeRef.current = layout.cards.size <= WHOLE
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
      const el = worldRef.current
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
    const { x, y, k } = transformRef.current
    const delta = anchorShift(before, after, k)
    // The world and the cards use the same easing and duration: the two moves cancel on the anchor.
    if (delta.x || delta.y) go(x + delta.x, y + delta.y, k)
  }, [layout]) // eslint-disable-line react-hooks/exhaustive-deps

  // While the chart is still in its opening view, what arrives late (relationship lines, the bars) refits it.
  useEffect(() => {
    if (!opening.current || movedRef.current) return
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
    sizeRef.current = { w: canvasRef.current!.clientWidth, h: canvasRef.current!.clientHeight }
    const now = `${sizeRef.current.w}x${sizeRef.current.h}`
    if (now === sized.current) return
    sized.current = now
    if (!movedRef.current) fitStart()
    // The same view in a window of another size: the paper is cut to it, and more of the chart may be in sight.
    else { movePaper(paperRef.current!, worldRef.current!, sizeRef.current, transformRef.current); keepInView(); look() }
  })
  useEffect(() => {
    const ro = new ResizeObserver(() => onResize())
    ro.observe(canvasRef.current!)
    return () => {
      ro.disconnect()
      clearTimeout(restTimerRef.current)
      clearTimeout(refitTimer.current)
    }
  }, [])

  return { anchorForEdit, linkAnchor, startAtRef }
}
