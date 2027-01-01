'use client'
// Under a value: where it comes from, and the other versions of it. Split from person-details.tsx.
import { useMemo, useState } from 'react'
import { BookOpen, FilePlus2, TriangleAlert } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp, useDates } from '@/lib/client'
import { accept, addVersion, hasConflict, NAME_FIELDS, reject, RELIABILITY, restore, setSource, sourceOf, versions, type ClaimPatch } from '@/lib/claims'
import { cn } from '@/lib/utils'
import type { ClaimField, Person, Source } from '@/lib/types'
import { SearchField } from './ui/search-field'
import { ActionButton } from './ui/action-button'
import { IconButton } from './ui/icon-button'
import { foldText } from '@/lib/util/fold'
import { Input } from '@/components/ui/input'
import { Radio } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'

export const FIELD_LABELS: Record<ClaimField, string> = {
  givenName: 'Given name', patronymic: 'Patronymic', surname: 'Surname', maidenName: 'Maiden name',
  birthDate: 'Date of birth_label', deathDate: 'Date of death_label', birthPlace: 'Birthplace', deathPlace: 'Place of death',
}

const REJECT_REASONS = ['typo', 'another person', 'disproved by a document']

/** Under a value: where it comes from and whether others disagree. A click opens all its versions. */
export function Versions({ person, field, current, change, attach }: { person: Person; field: ClaimField; current: () => Person; change: (p: ClaimPatch) => void; attach: (s: Source) => void }) {
  const { t, canEdit, graph } = useApp()
  const d = useDates()
  // A date version is shown, and typed, in the person's format; it is stored in the stored form.
  const isDate = field === 'birthDate' || field === 'deathDate'
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  // Only the open chooser needs the archive-wide list. Typing a new claim reuses it.
  const known = useMemo(() => {
    if (!open || !canEdit) return []
    const sources = new Map<string, Source>()
    for (const source of person.sources) if (source.id) sources.set(source.id, source)
    for (const p of graph.persons) {
      for (const source of p.sources) if (source.id) sources.set(source.id, source)
    }
    return [...sources.values()]
  }, [open, canEdit, person.sources, graph.persons])
  const list = versions(person, field)
  if (!list.length && (!canEdit || !(person as unknown as Record<string, unknown>)[field])) return <span />
  // A reader can do nothing about a missing source: no question without an answer.
  if (!canEdit && !list.some((c) => c.status !== 'rejected' && sourceOf(person, c)) && list.filter((c) => c.status === 'possible').length === 0) return <span />
  const main = list.find((c) => c.status === 'accepted')
  const mainSource = main && sourceOf(person, main)
  const conflict = hasConflict(person, field)
  const others = list.filter((c) => c.status === 'possible').length
  const include = (id: string | null) => {
    const source = known.find(s => s.id === id)
    if (source) attach(source)
  }
  const unclaimedName = NAME_FIELDS.includes(field) && !person.claims.some((c) => c.field === field)
  // Nothing written yet means nothing to source: four empty links in a row said nothing.
  if (!main && !list.length) return null
  const label = conflict ? `+${others} ${mainSource?.title ?? t('add a source')}` : mainSource ? `${others ? `+${others} ` : ''}${mainSource.title}` : unclaimedName || main ? t('+ source') : t('+ another version')
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton size="sm" icon={conflict ? TriangleAlert : mainSource ? BookOpen : FilePlus2}
          aria-label={[t('Versions'), t(FIELD_LABELS[field]), main?.value, label].filter(Boolean).join(' · ')}
          className={cn('shrink-0', conflict ? 'text-destructive' : 'text-ink-soft')} />
      </PopoverTrigger>
      <PopoverContent size="lg" align="end" aria-label={t('Versions')} className="p-3 text-sm flex flex-col gap-3">
        <h5 className="flex items-center gap-2 font-medium"><BookOpen size={16} aria-hidden />{t('Versions')}</h5>
        {list.map((c) => {
          const source = sourceOf(person, c)
          const off = c.status === 'rejected'
          return (
            <div key={c.id} className={cn('border-t border-border pt-2 flex flex-col gap-2', off && 'opacity-60')}>
              <label className="flex items-center gap-2 min-w-0">
                {!off && canEdit && <Radio name={`main-${field}`} checked={c.status === 'accepted'} aria-label={t('Main value')} onChange={() => change(accept(current(), field, c.id))} />}
                <span className={cn('break-anywhere min-w-0', off ? 'line-through' : 'font-medium')}>{isDate ? d.date(c.value) : c.value}</span>
                <span className="ml-auto flex-none text-xs text-ink-faint">{t(off ? 'rejected' : c.status === 'accepted' ? 'main' : 'possible')}</span>
              </label>
              {off && c.reason && <span className="text-xs text-ink-soft">{t('Reason')}: {c.reason}</span>}
              <div className="flex flex-wrap items-center gap-x-2 min-w-0 text-xs text-ink-soft">
                {source && (!canEdit || off) && <span className="break-anywhere min-w-0">{source.title}</span>}
                {source && <span className="flex-none text-ink-faint">{t(RELIABILITY[source.reliability ?? 'copy'])}</span>}
                {canEdit && (off
                  ? <ActionButton action="restore" variant="link" size="xs" className="ms-auto gap-1" onClick={() => change(restore(current(), field, c.id))}>{t('Restore')}</ActionButton>
                  : <Button variant="link" size="xs" className="ml-auto flex-none hover:text-destructive" onClick={() => setRejecting(rejecting === c.id ? null : c.id)}>{t('Reject_refuse')}</Button>)}
              </div>
              {canEdit && !off && known.length > 0 && (
                <Evidence known={known} selected={c.sourceId} onPick={id => { include(id); change(setSource(current(), field, c.id, id)) }} />
              )}
              {rejecting === c.id && (
                <div className="flex flex-wrap gap-1">
                  {REJECT_REASONS.map((r) => <Chip key={r} size="sm" onClick={() => { change(reject(current(), field, c.id, t(r))); setRejecting(null) }}>{t(r)}</Chip>)}
                </div>
              )}
            </div>
          )
        })}
        {canEdit && (
          <form className="border-t border-border pt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); let v = value.trim(); if (!v) return; if (isDate) { const stored = d.store(v); if (stored === null) return; v = stored } include(pending); change(addVersion(current(), field, v, pending)); setValue(''); setPending(null) }}>
            <label className="flex flex-col gap-1.5 font-medium">{t('Another version')}
              <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('Another version of the value')} aria-label={t('Another version of the value')} />
            </label>
            {!!value.trim() && known.length > 0 && <Evidence known={known} selected={pending} onPick={setPending} />}
            <ActionButton action="add" size="sm" type="submit" variant="secondary" className="self-end" disabled={!value.trim()}>{t('Add')}</ActionButton>
            {!known.length && <p className="text-xs text-ink-faint">{t('Add sources below, under Sources')}</p>}
          </form>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Choose evidence in place. No second overlay, even for an archive full of records. */
function Evidence({ known, selected, onPick }: { known: Source[]; selected: string | null; onPick: (id: string | null) => void }) {
  const { t } = useApp()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const term = foldText(query)
  const matches = known.filter(s => s.id !== selected && (!term || foldText([s.title, s.ref, s.date, s.page, s.record].join(' ')).includes(term)))
  const start = Math.min(page, Math.max(0, Math.ceil(matches.length / 3) - 1)) * 3
  const choice = known.find(s => s.id === selected)
  const alternatives = known.length - (choice ? 1 : 0)
  const describe = (s: Source) => [s.title || t('Untitled'), s.ref, s.date, s.page, s.record].filter(Boolean).join(' · ')
  return (
    <div role="group" aria-label={t('Source')} className="flex flex-col gap-1.5">
      {choice && <div className="flex items-start gap-2">
        <BookOpen size={14} className="mt-1 shrink-0" aria-hidden />
        <span className="min-w-0 break-anywhere">{describe(choice)}</span>
        <IconButton action="unlink" type="button" size="xs" aria-label={t('Remove source')} className="ms-auto" onClick={() => onPick(null)} />
      </div>}
      {alternatives > 0 && <div className="flex items-center gap-2 text-xs text-ink-soft">
        <span>{choice ? t('Replace') : t('add a source')}</span>
        {matches.length > 3 && <span className="ms-auto inline-flex items-center gap-1 tabular-nums">
          <IconButton type="button" action="previous" size="xs" aria-label={t('Previous page')} disabled={!start} onClick={() => setPage(start / 3 - 1)} />
          {start + 1}–{Math.min(start + 3, matches.length)} / {matches.length}
          <IconButton type="button" action="next" size="xs" aria-label={t('Next page')} disabled={start + 3 >= matches.length} onClick={() => setPage(start / 3 + 1)} />
        </span>}
      </div>}
      {(alternatives > 3 || query) && <SearchField aria-label={t('Search sources')} placeholder={t('Search sources')} value={query} onValueChange={v => { setQuery(v); setPage(0) }} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} />}
      {alternatives > 0 && !matches.length && <span role="status" className="text-xs text-ink-soft">{t('Nothing found.')}</span>}
      {matches.slice(start, start + 3).map(s => (
        <ActionButton key={s.id} type="button" action="link" size="sm" variant="link"
          className="gap-2 text-start break-anywhere" onClick={() => { setQuery(''); setPage(0); onPick(s.id!) }}>
          {describe(s)}
        </ActionButton>
      ))}
    </div>
  )
}
