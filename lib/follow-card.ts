import { useLayoutEffect, type RefObject } from 'react'

/**
 * The person's card as the page has it now, told by the card itself (and by the frame that stands for it while its file
 * comes) as it is drawn: before the browser paints. What keeps clear of the card (the main bar, the rail, the bottom row)
 * then takes its new place in the card's own first frame. Watched from outside, it heard of the card a frame or several
 * after it was seen, and jumped.
 */
let card: HTMLElement | null = null
const followers = new Set<(card: HTMLElement | null) => void>()
const tell = () => followers.forEach((changed) => changed(card))

/** For the card: `size` names everything that changes its width. */
export function useTellCard(ref: RefObject<HTMLElement | null>, size: readonly unknown[] = []) {
  useLayoutEffect(() => {
    card = ref.current
    tell()
  }, [ref, ...size]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const own = ref.current
    // Another person's card, or the card itself in place of its frame, may have come in the same render.
    return () => { if (card === own) { card = null; tell() } }
  }, [ref])
}

/**
 * `changed` is called with the card at once, as it comes, changes its size and goes. Returns what stops it.
 * A change of state made in it is painted together with the card.
 */
export function followCard(changed: (card: HTMLElement | null) => void) {
  let watched: HTMLElement | null = null
  const size = new ResizeObserver(() => changed(card))
  const heard = (now: HTMLElement | null) => {
    if (now !== watched) { size.disconnect(); watched = now; if (now) size.observe(now) }
    changed(now)
  }
  followers.add(heard)
  heard(card)
  return () => { followers.delete(heard); size.disconnect() }
}
