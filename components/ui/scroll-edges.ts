'use client'
import { useLayoutEffect, type RefObject } from 'react'

/**
 * Says on the element itself (`data-before`, `data-after`) on which sides it has more than is seen, for the fades in
 * globals.css (.edge-x, .edge-y). Written straight to the element and before the first frame: nothing is drawn twice.
 */
export function markEdges(el: HTMLElement, axis: 'x' | 'y') {
  const [at, room, all] = axis === 'x' ? [Math.abs(el.scrollLeft), el.clientWidth, el.scrollWidth] : [el.scrollTop, el.clientHeight, el.scrollHeight]
  el.toggleAttribute('data-before', at > 1)
  el.toggleAttribute('data-after', at + room < all - 1)
}

export function useScrollEdges(ref: RefObject<HTMLElement | null>, axis: 'x' | 'y') {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => markEdges(el, axis)
    read()
    const sizes = new ResizeObserver(read)
    const watch = () => { sizes.observe(el); for (const child of el.children) sizes.observe(child) }
    watch()
    const added = new MutationObserver(() => { watch(); read() })
    added.observe(el, { childList: true, subtree: axis === 'y' })
    el.addEventListener('scroll', read, { passive: true })
    return () => { sizes.disconnect(); added.disconnect(); el.removeEventListener('scroll', read) }
  }, [ref, axis])
}
