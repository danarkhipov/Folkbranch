'use client'
import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Floating things that follow a point on the chart (the tie bar, a badge's marker list, the drag ghost of a page, the map's
 * place card) cannot be a Radix Popover: Radix places its content from a trigger after a layout effect, one frame late and
 * by its own collision rules, while these are measured and placed by hand every frame of a pan or a zoom, against the cards
 * under them. They share Radix's portal, written here once; the "press elsewhere" rule is lib/floats.ts, as for every other.
 */

/** The body as the place of a floating box, rendered at once (Radix's Portal mounts after a layout effect, so the box cannot be measured on its first frame). */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body)
}
