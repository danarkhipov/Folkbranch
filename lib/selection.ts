// Who is selected, in a small store of its own. The card opens from this at once (components/card-host.tsx), while the
// rest of the app, which has a great deal to redraw for a new selection (the chart's rings, labels and bars), follows in a
// render that can wait (family-app.tsx). The card's first frame no longer waits for the chart.
import { useSyncExternalStore } from 'react'

let current: string | null = null
const listeners = new Set<() => void>()

/** The selected person, or null. */
export const selectedId = () => current

/** Selects someone (or no one). Listeners hear of it in the same task, so what they draw comes out in the next frame. */
export function selectPerson(id: string | null) {
  if (id === current) return
  current = id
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
