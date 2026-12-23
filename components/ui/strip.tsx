'use client'
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './button'
import { useScrollEdges } from './scroll-edges'

const CHOSEN = ':is([role="tab"], .strip-item)[data-state="active"], [role="radio"][data-state="checked"]'
/** Where the line must stand for the chosen one to be in its middle; the browser holds it to the line's two ends. */
const middle = (row: HTMLElement, one: HTMLElement) => {
  const r = row.getBoundingClientRect(), o = one.getBoundingClientRect()
  return row.scrollLeft + (o.left + o.width / 2) - (r.left + r.width / 2)
}

/**
 * One line of tabs or choices (class `strip`, globals.css) that never cuts a word: what does not fit is scrolled to, and the
 * side that has more fades out. The chosen one stands in the middle: at once and before the first frame when the line
 * appears, smoothly when another is chosen. Nothing is measured into the layout, so nothing moves after it is drawn.
 */
export function useStrip(row: RefObject<HTMLElement | null>, chosen: string) {
  const shown = useRef<string | null>(null)
  useLayoutEffect(() => {
    const el = row.current, one = el?.querySelector<HTMLElement>(CHOSEN)
    if (!el || !one) return
    const calm = shown.current === null || matchMedia('(prefers-reduced-motion: reduce)').matches
    shown.current = chosen
    if (el.scrollWidth > el.clientWidth + 1) el.scrollTo({ left: middle(el, one), behavior: calm ? 'instant' : 'smooth' })
  }, [row, chosen])
  useScrollEdges(row, 'x')
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    // The card dragged narrower, the screen turned: the chosen one stays in sight.
    let width = el.clientWidth
    const sizes = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      const one = el.querySelector<HTMLElement>(CHOSEN)
      if (one) el.scrollTo({ left: middle(el, one), behavior: 'instant' })
    })
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [row])
}

/**
 * The two arrows of a line of tabs, for a mouse only: a finger drags the line. They lie over its faded ends and take no room,
 * so the tabs stand where they stand whether or not there are arrows. The keyboard moves along the tabs by itself.
 */
export function StripArrows({ row }: { row: RefObject<HTMLElement | null> }) {
  const move = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.6, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  return (
    <>
      <Button variant="bare" className="tab-arrow" tabIndex={-1} aria-hidden="true" data-way="before" onClick={() => move(-1)}><ChevronLeft size={18} /></Button>
      <Button variant="bare" className="tab-arrow" tabIndex={-1} aria-hidden="true" data-way="after" onClick={() => move(1)}><ChevronRight size={18} /></Button>
    </>
  )
}

/** The place of a line and its arrows; give the line (`row`) the class `strip`. */
export const StripBox = ({ row, className, children }: { row: RefObject<HTMLElement | null>; className?: string; children: ReactNode }) => (
  <div className={className ? `strip-box ${className}` : 'strip-box'}>{children}<StripArrows row={row} /></div>
)
