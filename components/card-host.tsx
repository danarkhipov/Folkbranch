'use client'
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useApp } from '@/lib/client'
import { useSelectedId } from '@/lib/selection'
import type { SearchHit } from './person-pickers'

const PersonPanelLazy = dynamic(() => import('./person-panel').then((m) => m.PersonPanel), { ssr: false })
/** The card itself once its code has come (it is fetched when a card is hovered or focused): a lazy component still takes a render to resolve, and the card's first frame waits for it. */
let loadedPanel: typeof PersonPanelLazy | null = null
export const loadPanel = () => import('./person-panel').then((m) => { loadedPanel = m.PersonPanel })

/**
 * The person's card, drawn from the selection store. A click on a person reaches this and nothing else at once: the card is
 * what the click is for, and the rest of the app takes the new selection in the render that follows.
 */
export function CardHost({ mapOn, mapCard, hit, onClearHit, onClose, onDelete }: { mapOn: boolean; mapCard: boolean; hit: SearchHit | null; onClearHit: () => void; onClose: () => void; onDelete: (id: string) => void }) {
  const { byId } = useApp()
  const id = useSelectedId()
  const person = id ? byId.get(id) : undefined
  const open = !!person && !person.hidden && (!mapOn || mapCard)
  // Which component draws the card is chosen while none is open: swapping it under an open card would draw it again.
  const [kept, setKept] = useState({ open: false, Panel: PersonPanelLazy })
  if (kept.open !== open) setKept({ open, Panel: open ? (loadedPanel ?? PersonPanelLazy) : kept.Panel })
  const PersonPanel = kept.Panel
  return open ? <PersonPanel key={person.id} person={person} hit={hit?.personId === person.id ? hit : null} onClearHit={onClearHit} onClose={onClose} onDelete={onDelete} /> : null
}
