'use client'
import { memo } from 'react'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { useApp } from '@/lib/client'
import { useSelectedId } from '@/lib/selection'
import type { SearchHit } from './person-pickers'

const PersonPanel = lazyPart(() => import('./person-panel').then((m) => m.PersonPanel), { frame: FRAMES.card, rank: 1, name: 'card' })
/** Fetched when a card is hovered or focused: once here, the card draws in the same frame as the click. */
export const loadPanel = () => PersonPanel.preload().catch(() => {})

/**
 * The person's card, drawn from the selection store. A click on a person reaches this and nothing else at once: the card is
 * what the click is for, and the rest of the app takes the new selection in the render that follows.
 */
export const CardHost = memo(function CardHost({ mapOn, mapCard, hit, onClearHit, onClose, onDelete }: { mapOn: boolean; mapCard: boolean; hit: SearchHit | null; onClearHit: () => void; onClose: () => void; onDelete: (id: string) => void }) {
  const { byId } = useApp()
  const id = useSelectedId()
  const person = id ? byId.get(id) : undefined
  const open = !!person && !person.hidden && (!mapOn || mapCard)
  return open ? <PersonPanel key={person.id} person={person} hit={hit?.personId === person.id ? hit : null} onClearHit={onClearHit} onClose={onClose} onDelete={onDelete} /> : null
})
