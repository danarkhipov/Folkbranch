// Who is selected, and the one place that says so: this store, which also keeps the address (?p=) in step, so that a
// reload or a sent link opens the same card. The card draws from it at once (components/card-host.tsx); the rest of the
// app, which has a great deal to redraw for a new person, follows in a render that can wait (components/use-selection.ts).
import { useSyncExternalStore } from 'react'

let current: string | null | undefined
const listeners = new Set<() => void>()

const fromAddress = () => (typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('p'))

/** The selected person, or null. */
export const selectedId = () => (current === undefined ? (current = fromAddress()) : current)

/** Selects someone (or no one). Listeners hear of it in the same task, so what they draw comes out in the next frame. */
export function selectPerson(id: string | null) {
  if (id === selectedId()) return
  current = id
  if (typeof location !== 'undefined') {
    const url = new URL(location.href)
    if (id) url.searchParams.set('p', id)
    else url.searchParams.delete('p')
    history.replaceState(null, '', url)
  }
  for (const l of [...listeners]) l()
}

export function subscribeSelection(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The selected person, as the card sees it. */
export function useSelectedId(): string | null {
  return useSyncExternalStore(subscribeSelection, selectedId, () => null)
}
