/**
 * One open panel on a control surface. The app's buttons are grouped by where they stand (a surface): the main bar and what it opens
 * (search, settings, History, Review, the assistant, About), the row under the chart (who to show, groups, overview, print), and
 * the view's corner (layers, legend). A panel claims its surface when it opens, and the one that was open there closes. A window
 * (a modal one) puts away everything that is open; on a phone, where the bars are one row and a sheet covers the screen, every
 * surface is one. A thing that is not claimed here (a list inside a card, a dialog of confirmation) is left alone, as is a
 * panel of another surface that stands clear of this one.
 *
 * Floating lists and popovers still close one another through lib/floats.ts; this is the part that reaches panels that are not
 * floats (a side panel, the legend, a window) and keeps one open per surface.
 */
import { useEffect, useRef } from 'react'

export type PanelSurface = 'main' | 'bottom' | 'view'
/** float: a popover or menu; side: a docked or sheet panel; window: a modal dialog. */
export type PanelKind = 'float' | 'side' | 'window'

interface Claim { id: string; surface: PanelSurface; kind: PanelKind; close: () => void }
const claims = new Map<string, Claim>()

/** Under this width the bars are one row and a sheet covers the screen (the phone layout of the app). */
const PHONE = 640
const phone = () => typeof window !== 'undefined' && window.innerWidth <= PHONE
/** Under this width a side panel (a sheet or the chat) is wide enough to lie over the rows and the corner: it is one place with all of them. */
const SHEET = 1000
const sheetOver = () => typeof window !== 'undefined' && window.innerWidth < SHEET

/**
 * `id` opens on `surface`: what else is open there closes. Returns the release for when it closes. `from` are the ids of what it was
 * opened from (a popover inside the phone's More menu): those stay, it is drawn inside them.
 */
export function claimPanel(id: string, surface: PanelSurface, kind: PanelKind, close: () => void, from: string[] = []) {
  const here: PanelSurface = phone() ? 'main' : surface
  const mine: Claim = { id, surface: here, kind, close }
  for (const other of [...claims.values()]) {
    if (other.id === id || from.includes(other.id)) continue
    if (kind === 'window' || other.surface === here || (sheetOver() && (kind === 'side' || other.kind === 'side'))) { claims.delete(other.id); other.close() }
  }
  claims.set(id, mine)
  return () => { if (claims.get(id) === mine) claims.delete(id) }
}

/** Closes what is open on `surface` (or everything), for a button that does not open a panel of its own. */
export function closePanels(surface?: PanelSurface) {
  for (const c of [...claims.values()]) if (!surface || c.surface === surface || phone()) { claims.delete(c.id); c.close() }
}

/** A panel whose open state a component holds: claims its surface while `open`. `surface` undefined leaves it unclaimed. */
export function useExclusivePanel(id: string, surface: PanelSurface | undefined, kind: PanelKind, open: boolean, close: () => void, from?: () => string[]) {
  const closeRef = useRef(close), fromRef = useRef(from)
  useEffect(() => { closeRef.current = close; fromRef.current = from })
  useEffect(() => (open && surface ? claimPanel(id, surface, kind, () => closeRef.current(), fromRef.current?.()) : undefined), [open, id, surface, kind])
}
