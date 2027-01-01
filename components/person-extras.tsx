'use client'
import { sync, api, useApp, useDates, useWords } from '@/lib/client'
import { useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { findPlace, onMap, placeChain, placeMatches, placeProblem } from '@/lib/places'
import { DATE_PROBLEM_TEXT, dateProblem } from '@/lib/date-checks'
import { tooYoung } from '@/lib/relation-rules'
import { useProblemWords } from './use-link-check'
import { yearOf, type Contacts, type Person } from '@/lib/types'
import { GrowText } from './person-fields'
import { usePlaces } from './places-tab'
import { Button } from '@/components/ui/button'
import { qk } from '@/lib/query-keys'

/**
 * Under a place as written: what it belonged to and what it was also called, once someone has said so.
 * A place the archive does not know, or one with no point, is said out loud: without it the event never
 * reaches the map, and nobody would guess why from the empty field alone.
 */
export function PlaceHint({ text, placeId, onPick }: { text: string; placeId?: string | null; onPick?: (placeId: string | null) => void }) {
  const { t, canEdit, notify } = useApp()
  const qc = useQueryClient()
  const { data: places = [] } = usePlaces()
  const problem = placeProblem(text, places, placeId)
  if (problem === 'ambiguous') {
    // Two villages of one name: the person chooses which one; the text stays as written.
    const choices = placeMatches(text, places)
    return (
      <span className="text-xs text-ink-soft break-anywhere">
        {t('several places have this name; which one?')}
        {choices.map((p) => (
          <Button key={p.id} type="button" disabled={!onPick} variant="link" className="ml-1.5 disabled:no-underline" onClick={() => onPick?.(p.id)}>
            {placeChain(p, places).map((x) => x.name).join(' → ')}
          </Button>
        ))}
      </span>
    )
  }
  const reset = canEdit && onPick && placeId && placeMatches(text, places).length > 1
    ? <Button type="button" variant="link" className="ms-1.5" onClick={() => onPick(null)}>{t('Reset')}</Button>
    : null
  if (problem) {
    const add = async () => {
      try {
        await api('places', { method: 'POST', json: { name: text.split(',')[0].trim() } })
        await qc.invalidateQueries({ queryKey: qk.places })
      } catch { notify(t('Not saved. What you wrote is still on this screen. Check the connection and try again.'), [], true) }
    }
    return (
      <span className="text-xs text-ink-soft break-anywhere">
        {t(problem === 'unknown' ? 'not among the places' : 'place has no coordinates')} · {t('the event will not reach the map')}
        {problem === 'unknown' && canEdit && onPick && <> · <Button type="button" variant="link" onClick={add}>{t('add the place')}</Button></>}
        {reset}
      </span>
    )
  }
  const place = findPlace(text, places, placeId)
  if (!onMap(place)) return null
  const up = placeChain(place, places).slice(1).map((p) => p.name)
  const also = place.otherNames.map((n) => n.name).filter((n) => n.toLowerCase() !== text.trim().toLowerCase())
  if (!up.length && !also.length && !reset) return null
  return (
    <span className="text-xs text-ink-soft break-anywhere">
      {up.join(' → ')}{up.length && also.length ? ' · ' : ''}{also.length ? `${t('also')} ${also.join(', ')}` : ''}
      {reset}
    </span>
  )
}

/**
 * Under a date: a year that cannot be right for this life, said at once, with the likely slip mended in one press
 * (2034 → 1934). A date that may be right is never changed for the person.
 */
export function DateHint({ date, field, person, what, onFix }: { date: string; field: 'birth' | 'death' | 'fact'; person: Person; what?: string; onFix?: (date: string) => void }) {
  const { t, graph } = useApp()
  const d = useDates()
  const words = useProblemWords()
  const life = { born: yearOf(person.birthDate) ?? person.birthYear ?? null, died: yearOf(person.deathDate) ?? person.deathYear ?? null, what }
  const problem = dateProblem(date, field, life)
  // A year of birth that does not fit the parents or children already linked is said here too.
  const born = field === 'birth' ? yearOf(date) : null
  const young = born ? tooYoung(graph, person.id, born) : []
  if (!problem && !young.length) return null
  return (
    <span role="status" className="text-xs text-rust break-anywhere">
      {problem && t(DATE_PROBLEM_TEXT[problem.kind])}
      {problem?.fix && onFix && <> · <Button type="button" variant="link" onClick={() => onFix(problem.fix!)}>{t('change to')} {d.date(problem.fix)}</Button></>}
      {young.map((p, i) => <span key={i} className="block">{words(p)}</span>)}
    </span>
  )
}

const contactLimit = { phone: 80, email: 200, address: 400, note: 1000 }
const FIELDS: [keyof Contacts, string, string][] = [['phone', 'Phone', '+7 …'], ['email', 'Email', 'name@example.org'], ['address', 'Address', 'town, street, house'], ['note', 'Note', 'for example, call in the evening']]

/** How to reach a living relative. Asked for only by editors, and kept away from everything that leaves the archive. */
export function ContactsBlock({ personId }: { personId: string }) {
  const { t, notify } = useWords()
  const key = qk.contactsOf(personId)
  const { data, dataUpdatedAt } = useQuery({ queryKey: key, queryFn: () => api<Contacts>(`persons/${personId}/contacts`) })
  useSyncExternalStore(sync.status.subscribe, sync.status.version, sync.status.version)
  const [editing, setEditing] = useState<{ field: keyof Contacts; value: string; seen: string } | null>(null)
  if (!data) return null
  const shown = { ...data }
  for (const m of sync.shown(dataUpdatedAt)) if (m.entity === 'contact' && m.payload.id === personId) Object.assign(shown, m.payload.patch)
  // A reply to the previous field must never replace the field being typed.
  const save = async (field: keyof Contacts) => {
    if (editing?.field !== field) return
    const value = editing.value.trim()
    if (value !== editing.seen) {
      const answer = await sync.mutate('contact', 'update', { id: personId, patch: { [field]: value }, seen: { [field]: editing.seen } }, { key: `contact:${personId}`, wait: 0 })
      if (answer.status === 'refused') return notify(t('Could not save'), [], true)
    }
    setEditing(current => current === editing ? null : current)
  }
  return (
    <section className="flex flex-col gap-1.5">
      <h4 className="text-base font-medium">{t('How to reach')}</h4>
      <p className="text-xs text-ink-soft">{t('Editors only. Never in files, exports or the assistant\'s answers.')}</p>
      <div className="grid grid-cols-[var(--label,72px)_minmax(0,1fr)] gap-x-2 gap-y-1 items-baseline">
        {FIELDS.map(([k, label, hint]) => (
          <label key={k} className="contents">
            <span className="text-xs text-ink-faint">{t(label)}</span>
            <GrowText contact confirmed={shown[k]} maxLength={contactLimit[k]} value={editing?.field === k ? editing.value : shown[k]} placeholder={t(hint)} aria-label={t(label)} className="text-ink" onChange={(e) => setEditing({ field: k, value: e.target.value, seen: editing?.field === k ? editing.seen : shown[k] })} onBlur={() => void save(k)} />
          </label>
        ))}
      </div>
    </section>
  )
}
