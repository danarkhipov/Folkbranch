'use client'
// What the card's details save, and how: lists are merged with what was last written, and marking someone deceased, which
// opens the card to readers, is said first. Split from person-details.tsx.
import { useEffect, useState } from 'react'
import { useApp } from '@/lib/client'
import { editValue, type ClaimPatch } from '@/lib/claims'
import { listWriter, type ListSend } from '@/lib/list-writes'
import { personName, type ClaimField, type Person, type Source } from '@/lib/types'

export function useCardWriter(person: Person, send: ListSend<Partial<Person>>) {
  const { t, confirm } = useApp()
  // The card itself says when a save fails, with a way to try again.
  const [writer] = useState(() => listWriter({ facts: person.facts, sources: person.sources, tags: person.tags, claims: person.claims }, (patch, base, kept) => send(patch, base, kept)))
  useEffect(() => writer.sync({ facts: person.facts, sources: person.sources, tags: person.tags, claims: person.claims }), [writer, person.facts, person.sources, person.tags, person.claims])
  /** The person as the next change must see it: lists as last written. */
  const current = (): Person => ({ ...person, claims: writer.get('claims'), sources: writer.get('sources') })
  const change = (patch: ClaimPatch) => writer.merge(patch)
  const saveClaimField = (field: ClaimField) => (v: string) => change(editValue(current(), field, v))
  const patch = writer.write as (p: Partial<Person>) => void
  /** Being alive is what hides a card from readers, so this opens it to them: said before, not found out after. One an editor keeps back stays hidden. */
  const seenByReaders = async () => !!person.keepPrivate || confirm(t('{name}: mark as deceased?').replace('{name}', () => personName(person) || t('Untitled')), t('Mark as deceased'), t('Until now only editors saw this card. People who can only view, and people with a view link, will see it: the name, dates, places, pages and stories. To keep it hidden, cancel and first turn on «Only editors can see this person» in the card settings.'))
  const markDeceased = async () => {
    if (!(await seenByReaders())) return false
    patch({ living: false })
    return true
  }
  const edit = writer.edit
  /** A date of death written for someone living opens the card to readers, so it is said first, as with the status switch. */
  const saveDeath = async (v: string) => { if (!v || !person.living || await seenByReaders()) void saveClaimField('deathDate')(v) }
  const save = (key: keyof Person) => (v: string) => patch({ [key]: v })
  /** A source found on another person's card is the same document: it joins this card too. */
  const attachSource = (source: Source) => {
    if (!writer.get('sources').some((x) => x.id === source.id)) writer.merge({ sources: [...writer.get('sources'), source] })
  }
  return { writer, current, change, saveClaimField, patch, edit, markDeceased, saveDeath, save, attachSource }
}
export type CardWriter = ReturnType<typeof useCardWriter>
