import { useLayoutEffect, type RefObject } from 'react'

/** The longest word of `text` in this font, in px. */
let pen: CanvasRenderingContext2D | null = null
function widest(text: string, font: string): number {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return 0
  pen.font = font
  return Math.max(0, ...text.split(/\s+/).map((word) => pen!.measureText(word).width))
}

/**
 * A heading whose longest word is wider than its column gets smaller letters, down to `least` px, rather than a word broken in two.
 * `box` holds the text and nothing else that has a width of its own; its size from the stylesheet is the largest one.
 */
export function useFitWords(box: RefObject<HTMLElement | null>, text: string, least = 18) {
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => {
      el.style.removeProperty('font-size')
      const style = getComputedStyle(el)
      const size = parseFloat(style.fontSize)
      // Two pixels for the caret at the end of the line.
      const room = el.clientWidth - 2
      const word = widest(text, `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`)
      if (room > 0 && word > room) el.style.setProperty('font-size', `${Math.max(least, Math.floor((size * room * 10) / word) / 10)}px`)
    }
    fit()
    let width = el.clientWidth
    let frame = 0
    // In the next frame: a new size of the letters changes the height of what is being observed.
    const sizes = new ResizeObserver(() => { if (el.clientWidth !== width) { width = el.clientWidth; cancelAnimationFrame(frame); frame = requestAnimationFrame(fit) } })
    sizes.observe(el)
    let live = true
    void document.fonts?.ready.then(() => { if (live) fit() })
    return () => { live = false; cancelAnimationFrame(frame); sizes.disconnect() }
  }, [box, text, least])
}
