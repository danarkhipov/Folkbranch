'use client'
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Floating things that follow a point on the chart (the tie bar, a badge's marker list, the drag ghost of a page, the map's
 * place card) cannot be a Radix Popover: Radix places its content from a trigger after a layout effect, one frame late and
 * by its own collision rules, while these are measured and placed by hand every frame of a pan or a zoom, against the cards
 * under them. They share the two things Radix would give: one portal and one "press elsewhere" rule, written once here.
 */

/** The body as the place of a floating box, rendered at once (Radix's Portal mounts after a layout effect, so the box cannot be measured on its first frame). */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}

/**
 * Calls `onOutside` for a press (pointer down, capture phase) that lands outside the floating box: `inside` says whether a
 * target belongs to it (the box, and the control that opened it). Escape is the surface's own (`useEscape`).
 */
export function useOutsidePress(active: boolean, inside: (target: EventTarget | null) => boolean, onOutside: () => void) {
  const latest = useRef({ inside, onOutside })
  useLayoutEffect(() => { latest.current = { inside, onOutside } })
  useEffect(() => {
    if (!active) return
    const press = (e: PointerEvent) => { if (!latest.current.inside(e.target)) latest.current.onOutside() }
    window.addEventListener('pointerdown', press, true)
    return () => window.removeEventListener('pointerdown', press, true)
  }, [active])
}
