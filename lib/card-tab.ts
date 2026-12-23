'use client'
import { useEffect } from 'react'

/**
 * A request, from outside a person's card, to show one of its tabs: a marker on the chart opens the card on its Genogram
 * tab, at that marker. The card may already be open (it hears the request) or open because of it (it reads it once).
 */
export interface CardTabRequest { personId: string; tab: string; markerKind?: string; pageId?: string }

let pending: CardTabRequest | null = null
const EVENT = 'folkbranch:card-tab'

export function requestCardTab(req: CardTabRequest) {
  pending = req
  window.dispatchEvent(new CustomEvent<CardTabRequest>(EVENT, { detail: req }))
}

/** The tab a card that is opening for this person should start on, if one was asked for. */
export const pendingCardTab = (personId: string) => (pending?.personId === personId ? pending.tab : null)

/** Shows the asked-for marker in the open tab: scrolled into view and marked for a moment. */
function showMarker(kind: string) {
  let tries = 0
  const look = () => {
    const row = document.querySelector<HTMLElement>(`.panel [data-marker-kind="${CSS.escape(kind)}"]`)
    if (!row) { if (++tries < 20) setTimeout(look, 50); return }
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    row.classList.remove('geno-flash')
    void row.offsetWidth
    row.classList.add('geno-flash')
    setTimeout(() => row.classList.remove('geno-flash'), 1600)
  }
  look()
}

/** A card follows requests for its person: switches to the tab and shows the marker asked for. */
export function useCardTabRequests(personId: string, setTab: (tab: string) => void, setPageId?: (id: string | undefined) => void) {
  useEffect(() => {
    const take = (req: CardTabRequest | null) => {
      if (!req || req.personId !== personId) return
      pending = null
      if (req.tab === 'pages') setPageId?.(req.pageId)
      setTab(req.tab)
      if (req.markerKind) showMarker(req.markerKind)
    }
    take(pending)
    const hear = (e: Event) => take((e as CustomEvent<CardTabRequest>).detail)
    window.addEventListener(EVENT, hear)
    return () => window.removeEventListener(EVENT, hear)
  }, [personId, setTab, setPageId])
}
