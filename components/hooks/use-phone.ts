import { useSyncExternalStore } from 'react'

/**
 * A phone, upright or on its side: the card is laid out to spend its few pixels on the text (the same query as the "card on a phone"
 * block of globals.css). Asked of the window, not of the card: a narrow card on a tablet keeps its own layout.
 */
export const PHONE = '(max-width: 640px), (max-height: 500px)'

const watch = (tell: () => void) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', tell)
  return () => query.removeEventListener('change', tell)
}
export const isPhone = () => typeof window !== 'undefined' && window.matchMedia(PHONE).matches
export const usePhone = () => useSyncExternalStore(watch, isPhone, () => false)
