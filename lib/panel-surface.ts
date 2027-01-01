/**
 * One open panel at a time, at every width. The app's buttons stand on three bars (the main bar and what it opens, the row under
 * the chart, the view's corner), and a panel opened from any of them puts away the one that is open, wherever that one was opened:
 * History closes the legend, the legend closes History, Review closes Layers. The three names stay as a record of where a button
 * stands, but they no longer keep panels apart. A window (a modal one) puts away everything that is open. A thing that is not
 * claimed here (a list inside a card, a dialog of confirmation) is left alone, and so is what a panel was opened from (a popover
 * inside the phone's More menu).
 *
 * Floating lists and popovers still close one another through lib/floats.ts; this is the part that reaches panels that are not
 * floats (a side panel, the legend, a window) as well.
 */
import { useEffect, useRef } from 'react'

export type PanelSurface = 'main' | 'bottom' | 'view'
/** float: a popover or menu; side: a docked or sheet panel; window: a modal dialog. */
export type PanelKind = 'float' | 'side' | 'window'

interface Claim { id: string; surface: PanelSurface; kind: PanelKind; close: () => void }
const claims = new Map<string, Claim>()

/**
 * `id` opens: whatever else is open, on any bar, closes. Returns the release for when it closes. `from` are the ids of what it was
 * opened from (a popover inside the phone's More menu): those stay, it is drawn inside them.
 */
export function claimPanel(id: string, surface: PanelSurface, kind: PanelKind, close: () => void, from: string[] = []) {
  const mine: Claim = { id, surface, kind, close }
  for (const other of [...claims.values()]) {
    if (other.id === id || from.includes(other.id)) continue
    claims.delete(other.id); other.close()
  }
  claims.set(id, mine)
  return () => { if (claims.get(id) === mine) claims.delete(id) }
}

/** A panel whose open state a component holds: claims its surface while `open`. `surface` undefined leaves it unclaimed. */
export function useExclusivePanel(id: string, surface: PanelSurface | undefined, kind: PanelKind, open: boolean, close: () => void, from?: () => string[]) {
  const closeRef = useRef(close), fromRef = useRef(from)
  useEffect(() => { closeRef.current = close; fromRef.current = from })
  useEffect(() => (open && surface ? claimPanel(id, surface, kind, () => closeRef.current(), fromRef.current?.()) : undefined), [open, id, surface, kind])
}
