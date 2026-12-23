'use client'
import { useMedia } from './legend-panel'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { Baby, UserRound, MapPin, TriangleAlert, BookOpen, FilePlus2, Cross, ALargeSmall } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useApp, useDates } from '@/lib/client'
import { formatDate } from '@/lib/dates-format'
import { translate } from '@/lib/i18n'
import { accept, addVersion, editValue, hasConflict, NAME_FIELDS, reject, RELIABILITY, restore, setSource, sourceOf, summary, versions, type ClaimPatch } from '@/lib/claims'
import { listWriter } from '@/lib/list-writes'
import { ActionIcon } from './ui/action-button'
import { SwitchRow } from '@/components/ui/switch'
import { ageWords } from '@/lib/names'
import { cn } from '@/lib/utils'
import { personName, shownTags, type Fact, type FactPerson, type ClaimField, type Person, type Reliability, type Source } from '@/lib/types'
import { fieldsFor, firstRole, ROLES } from '@/lib/fact-kinds'
import { PersonPopover } from './person-pickers'
import { ContactsBlock, DateHint, PlaceHint } from './person-extras'
import { useRepositories } from './places-tab'
import { LifeLine } from './person-life'

import { AddMenu, Field, GrowText, Hints, OpenAddress, ReadText, TagInput, DateField, Segmented } from './person-fields'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Radio } from '@/components/ui/checkbox'
import { Disclosure } from '@/components/ui/section'
import { IconButton, CloseButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'

const MergeDialog = lazyPart(() => import('./merge-dialog').then((m) => m.MergeDialog), { rank: 17, name: 'merge', frame: FRAMES.merge })

/** One dated fact: what happened, when, where, a note and where it is known from. Saved when the field loses focus. */
function FactRow({ fact, person, kinds, places, onChange, onRemove }: { fact: Fact; person: Person; kinds: string[]; places: string[]; onChange: (f: Fact) => void; onRemove: () => void }) {
  const { t, archiveLang, dates } = useApp()
  const fmt = useDates()
  const at = (key: string) => translate(archiveLang, key)
  const [f, setF] = useState(fact)
  const [editing, setEditing] = useState<TextKey | null>(null)
  // The date is shown in the person's format while it is read and typed, and saved in the stored form when the field is left.
  const dateOf = (v: string) => formatDate(v, dates.lang, { format: dates.format })
  const [dateText, setDateText] = useState('')
  const saveDate = () => {
    const text = dateText.trim()
    if (text === dateOf(f.date).trim()) return
    const stored = text ? fmt.store(text) : ''
    if (stored === null) return
    const next = { ...f, date: stored }
    setF(next)
    commit(next)
  }
  useEffect(() => setF(fact), [fact])
  const extra = fieldsFor(f.kind, at)
  const commit = (next = f) => { if (JSON.stringify(next) !== JSON.stringify(fact)) onChange(next) }
  const field = (key: TextKey, placeholder: string, cls: string, known?: string[], auto?: boolean, name = placeholder) => {
    const value = key === 'date' ? (editing === 'date' ? dateText : dateOf(f.date)) : (f[key] ?? '')
    const typed = value.trim().toLowerCase()
    const hints = editing === key && typed && known ? known.filter((x) => x.toLowerCase().includes(typed) && x.toLowerCase() !== typed).slice(0, 5) : []
    return (
      <span className="relative flex items-start gap-1 min-w-0">
        <GrowText value={value} autoFocus={auto} placeholder={t(placeholder)} aria-label={t(name)} className={cls} onChange={(e) => (key === 'date' ? setDateText(e.target.value) : setF({ ...f, [key]: e.target.value }))} onFocus={() => { setEditing(key); if (key === 'date') setDateText(dateOf(f.date)) }} onBlur={() => { setEditing(null); if (key === 'date') saveDate(); else commit() }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
        <OpenAddress value={value} />
        {hints.length > 0 && <Hints items={hints} onPick={(x) => { const next = { ...f, [key]: x }; setF(next); commit(next) }} />}
      </span>
    )
  }
  const row = (label: string, key: TextKey, placeholder: string, known?: string[], auto?: boolean) => (
    <>
      <span className="text-xs text-ink-faint">{t(label)}</span>
      {/* A screen reader names the field ("Когда"), not its example ("например, 1912"). */}
      {key === 'date'
        ? <span className="flex min-w-0 flex-col">{field(key, placeholder, 'text-ink', known, auto, label)}{editing !== 'date' && <DateHint date={f.date} field="fact" person={person} what={f.kind} onFix={(date) => { const next = { ...f, date }; setF(next); commit(next) }} />}</span>
        : field(key, placeholder, 'text-ink', known, auto, label)}
    </>
  )
  return (
    <div className="group relative rounded-md border border-border px-2.5 py-1.5 flex flex-col gap-1 min-w-0">
      <div className="pr-6 max-sm:pr-9">{field('kind', 'What happened', 'font-medium', kinds, !fact.kind)}</div>
      <div className="grid grid-cols-[var(--label)_minmax(0,1fr)] gap-x-2 gap-y-0.5 items-baseline">
        {row('When', 'date', 'e.g. 1912', undefined, !!fact.kind)}
        {/* The place of a move or a residence, with the same hint the card gives: a place the archive cannot
            draw leaves the event off the map, and the reason belongs here, not only in the map's gap list.
            While the field is being typed in, the hint waits: half a word is not a wrong place. */}
        <span className="text-xs text-ink-faint">{t('Where')}</span>
        <span className="flex min-w-0 flex-col">{field('place', 'e.g. Paris', 'text-ink', places, false, 'Where')}<PlaceHint text={editing === 'place' ? '' : f.place} placeId={f.placeId} onPick={(placeId) => { const next = { ...f, placeId }; setF(next); commit(next) }} /></span>
        {extra.map((k) => (
          <Fragment key={k}>
            <span className="text-xs text-ink-faint">{t(k)}</span>
            <GrowText value={f.fields?.[k] ?? ''} placeholder={t(k)} aria-label={t(k)} className="text-ink" onChange={(e) => setF({ ...f, fields: { ...f.fields, [k]: e.target.value } })} onBlur={() => commit()} />
          </Fragment>
        ))}
        {row('Note', 'note', 'details')}
        {row('Source', 'source', 'document, archive, who told it')}
      </div>
      <People fact={f} onChange={(people) => { const next = { ...f, people }; setF(next); commit(next) }} />
      <RowRemove onRemove={onRemove} />
    </div>
  )
}

type TextKey = 'kind' | 'date' | 'place' | 'note' | 'source'

/** Godparents, witnesses, the priest: each with a role, a card if they have one, or only a name. */
function People({ fact, onChange }: { fact: Fact; onChange: (people: FactPerson[]) => void }) {
  const { t, byId } = useApp()
  const list = fact.people ?? []
  const set = (i: number, patch: Partial<FactPerson>) => onChange(list.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const roles = [...new Set([...ROLES.map((r) => t(r)), ...list.map((x) => x.role)])].map((r) => ({ value: r, label: r }))
  return (
    <div className="flex flex-col gap-1">
      {list.map((x, i) => {
        const card = x.personId ? byId.get(x.personId) : null
        return (
          <div key={i} className="flex flex-wrap items-center gap-1.5 min-w-0 text-sm">
            <Select size="sm" className="!w-auto" aria-label={t('Role')} value={x.role} onChange={(role) => set(i, { role })} options={roles} />
            {card
              ? <span className="min-w-0 break-anywhere">{personName(card) || t('Untitled')}</span>
              : <GrowText value={x.name} placeholder={t('Name as in the record')} aria-label={t('Name as in the record')} className="min-w-[8rem] flex-1" onChange={(e) => set(i, { name: e.target.value })} />}
            <PersonPopover onPick={(id) => { const p = byId.get(id); set(i, { personId: id, name: p ? personName(p) : x.name }) }}>
              <Button type="button" variant="link" size="xs">{t(card ? 'Another card' : 'Choose a card')}</Button>
            </PersonPopover>
            <IconButton action="remove" size="xs" tone="danger" className="ml-auto" aria-label={t('Remove participant')} onClick={() => onChange(list.filter((_, j) => j !== i))} />
          </div>
        )
      })}
      <Button type="button" variant="link" size="xs" className="self-start" onClick={() => onChange([...list, { personId: null, name: '', role: firstRole(fact.kind, t) }])}>+ {t('participant')}</Button>
    </div>
  )
}

/** Only on hover where there is hover; a finger always sees it. */
function RowRemove({ onRemove }: { onRemove: () => void }) {
  return <IconButton action="delete" size="xs" reveal className="absolute right-0.5 top-0.5" onClick={onRemove} />
}

/** Common kinds of fact, one click each, so the same wording is reused and GEDCOM gets its tags. */
const FACT_KINDS = ['Occupation', 'Residence', 'Education', 'Christening', 'Military service', 'Service_daemon', 'Award', 'Wound', 'Captivity', 'Move', 'Estate', 'Title', 'Membership', 'Languages', 'Physical description', 'Religion', 'Nationality', 'Burial', 'Cause of death']

/** Where genealogical records usually come from; the kind fills the title in one click. */
const SOURCE_RELIABILITY: Record<string, Reliability> = { 'Метрическая книга': 'original', 'Перепись': 'original', 'Архив ЗАГС': 'original', 'Военный архив': 'original', 'Семейный документ': 'original', 'Рассказ родных': 'witness' }

const SOURCE_KINDS = ['Parish register', 'Census', 'Civil registry', 'Military archive', 'Family document', 'Family account', '']

/** One source: where it is, its reference, the sheet and a link. Saved when a field loses focus. */
function SourceRow({ source, readOnly: locked, fresh, onChange, onRemove }: { source: Source; readOnly: boolean; fresh: boolean; onChange: (s: Source) => void; onRemove: () => void }) {
  const { t } = useApp()
  const [s, setS] = useState(source)
  const [editing, setEditing] = useState(fresh)
  const readOnly = locked || !editing
  // A family account has no archive reference to ask for.
  const personal = [t('Family account'), t('Family document')].includes(s.title)
  const { data: repos = [] } = useRepositories()
  const repoName = repos.find((r) => r.id === s.repositoryId)?.name ?? ''
  useEffect(() => setS(source), [source])
  const commit = () => { if (JSON.stringify(s) !== JSON.stringify(source)) onChange(s) }
  const field = (key: keyof Source, placeholder: string, cls: string, auto?: boolean) => (readOnly
    ? <ReadText value={String(s[key] ?? '')} className={cls} />
    : (
      <span className="flex items-start gap-1 min-w-0">
        <GrowText value={String(s[key] ?? '')} autoFocus={auto} placeholder={t(placeholder)} aria-label={t(placeholder)} className={cls} onChange={(e) => setS({ ...s, [key]: e.target.value })} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
        <OpenAddress value={String(s[key] ?? '')} />
      </span>
    ))
  const row = (label: string, key: keyof Source, placeholder: string, auto?: boolean) => (!readOnly || s[key]) && (
    <>
      <span className="text-xs text-ink-faint">{t(label)}</span>
      {field(key, placeholder, 'text-ink', auto)}
    </>
  )
  return (
    <div className="group relative flex flex-col gap-1 min-w-0 py-1.5">
      {!locked && !editing && <IconButton action="edit" size="xs" className="absolute end-0 top-0" aria-label={t('Edit') + ' · ' + t('Source')} onClick={() => setEditing(true)} />}
      <div className="pr-6 max-sm:pr-9">{field('title', 'Source name', 'font-medium', fresh && !source.title)}</div>
      <div className="grid grid-cols-[var(--label)_minmax(0,1fr)] gap-x-2 gap-y-0.5 items-baseline">
        <span className="text-xs text-ink-faint">{t('Kind')}</span>
        {readOnly
          ? <span className="text-ink-soft">{t(RELIABILITY[s.reliability ?? 'copy'])}</span>
          : <Select size="quiet" aria-label={t('Kind')} value={s.reliability ?? 'copy'} onChange={(v) => { const next = { ...s, reliability: v as Reliability }; setS(next); onChange(next) }} options={Object.entries(RELIABILITY).map(([k, v]) => ({ value: k, label: t(v) }))} />}
        {row(personal ? 'Details_more' : 'Reference', 'ref', personal ? 'who told it or where it is kept' : 'collection, series, file', fresh && !!source.title)}
        {(!personal || s.page) && row('Page_sheet', 'page', 'e.g. 12')}
        {row('Link_url', 'url', 'https://…')}
        {(!personal || s.record) && row('Entry', 'record', 'entry number, line')}
        {row('Date of the document', 'date', 'when it was written')}
        {(!personal || s.repositoryId) && (repoName || !readOnly) && (
          <>
            <span className="text-xs text-ink-faint">{t('Archive')}</span>
            {readOnly
              ? <span className="text-ink-soft break-anywhere">{repoName}</span>
              : <Select size="quiet" aria-label={t('Archive')} value={s.repositoryId ?? ''} onChange={(v) => { const next = { ...s, repositoryId: v || undefined }; setS(next); onChange(next) }} options={[{ value: '', label: repos.length ? t('Not chosen') : t('Archives are added under «Family overview»') }, ...repos.map((r) => ({ value: r.id, label: r.name }))]} />}
          </>
        )}
      </div>
      {(s.transcription || !readOnly) && (
        <Disclosure defaultOpen={!!s.transcription} title={<>{t('Transcription')}{s.transcription ? '' : ` (${t('empty')})`}</>} className="text-sm">
          {readOnly
            ? <p className="mt-1 whitespace-pre-wrap break-anywhere">{s.transcription}</p>
            : <GrowText value={s.transcription ?? ''} placeholder={t('The record as it reads')} aria-label={t('Transcription')} className="mt-1 w-full text-ink" onChange={(e) => setS({ ...s, transcription: e.target.value })} onBlur={commit} />}
        </Disclosure>
      )}
      {!readOnly && <>
        <RowRemove onRemove={onRemove} />
        <Button size="sm" variant="secondary" className="self-start" onClick={() => setEditing(false)}>{t('Done')}</Button>
      </>}
    </div>
  )
}

const NAME_LABELS: Partial<Record<ClaimField, string>> = { givenName: 'Given name', patronymic: 'Patronymic', surname: 'Surname', maidenName: 'Maiden name' }

const REJECT_REASONS = ['typo', 'another person', 'disproved by a document']

/** Under a value: where it comes from and whether others disagree. A click opens all its versions. */
function Versions({ person, field, current, change, attach }: { person: Person; field: ClaimField; current: () => Person; change: (p: ClaimPatch) => void; attach: (s: Source) => void }) {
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
  const pick = (id: string, then: (sourceId: string | null) => void) => {
    const s = known.find((x) => x.id === id)
    if (s) attach(s)
    then(id || null)
  }
  const sourceSelect = (selected: string | null, onPick: (id: string | null) => void) => (
    <Select size="quiet" className="[&>span:first-child]:whitespace-normal [&>span:first-child]:break-anywhere" aria-label={t('Source')} value={selected ?? ''} onChange={(v) => pick(v, onPick)} options={[{ value: '', label: t('add a source') }, ...known.map((s) => ({ value: s.id ?? '', label: s.title || t('Untitled') }))]} />
  )
  const unclaimedName = NAME_FIELDS.includes(field) && !person.claims.some((c) => c.field === field)
  const sourceWord = '+ source'
  const otherWord = '+ another version'
  // Nothing written yet means nothing to source: four empty links in a row said nothing.
  if (!main && !list.length) return null
  const label = conflict ? `+${others} ${mainSource?.title ?? t('add a source')}` : mainSource ? `${others ? `+${others} ` : ''}${mainSource.title}` : unclaimedName || main ? t(sourceWord) : t(otherWord)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="link" size="xs" title={label} aria-label={label} className={cn('min-h-6 min-w-6 max-w-32 whitespace-normal text-left break-anywhere', conflict ? 'text-destructive' : mainSource ? 'text-ink-soft' : 'text-ink-faint no-underline')}>{conflict && <TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden />}{mainSource || others ? label : <FilePlus2 size={14} aria-hidden />}</Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(320px,calc(var(--app-w)-32px))] p-2.5 text-sm flex flex-col gap-2">
        {list.map((c) => {
          const source = sourceOf(person, c)
          const off = c.status === 'rejected'
          return (
            <div key={c.id} className={cn('rounded-md border border-border px-2 py-1.5 flex flex-col gap-1', off && 'opacity-60')}>
              <label className="flex items-center gap-2 min-w-0">
                {!off && canEdit && <Radio name={`main-${field}`} checked={c.status === 'accepted'} aria-label={t('Main value')} onChange={() => change(accept(current(), field, c.id))} />}
                <span className={cn('break-anywhere min-w-0', off ? 'line-through' : 'font-medium')}>{isDate ? d.date(c.value) : c.value}</span>
                <span className="ml-auto flex-none text-xs text-ink-faint">{t(off ? 'rejected' : c.status === 'accepted' ? 'main' : 'possible')}</span>
              </label>
              {off && c.reason && <span className="text-xs text-ink-soft">{t('Reason')}: {c.reason}</span>}
              <div className="flex flex-wrap items-center gap-x-2 min-w-0 text-xs text-ink-soft">
                {canEdit && !off ? sourceSelect(c.sourceId, (id) => change(setSource(current(), field, c.id, id))) : source && <span className="break-anywhere min-w-0">{source.title}</span>}
                {source && <span className="flex-none text-ink-faint">{t(RELIABILITY[source.reliability ?? 'copy'])}</span>}
                {canEdit && (off
                  ? <Button variant="link" size="xs" className="ml-auto flex-none" onClick={() => change(restore(current(), field, c.id))}>{t('Restore')}</Button>
                  : <Button variant="link" size="xs" className="ml-auto flex-none hover:text-destructive" onClick={() => setRejecting(rejecting === c.id ? null : c.id)}>{t('Reject_refuse')}</Button>)}
              </div>
              {rejecting === c.id && (
                <div className="flex flex-wrap gap-1">
                  {REJECT_REASONS.map((r) => <Chip key={r} size="sm" onClick={() => { change(reject(current(), field, c.id, t(r))); setRejecting(null) }}>{t(r)}</Chip>)}
                </div>
              )}
            </div>
          )
        })}
        {canEdit && (
          <form className="flex flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); let v = value.trim(); if (!v) return; if (isDate) { const stored = d.store(v); if (stored === null) return; v = stored } change(addVersion(current(), field, v, pending)); setValue(''); setPending(null) }}>
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('Another version of the value')} aria-label={t('Another version of the value')} />
            <div className="flex items-center gap-2 min-w-0">
              {sourceSelect(pending, setPending)}
              <Button type="submit" variant="secondary" className="ml-auto flex-none" disabled={!value.trim()}>{t('Add')}</Button>
            </div>
            {!known.length && <p className="text-xs text-ink-faint">{t('Add sources below, under Sources')}</p>}
          </form>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function Details({ person, patch: send }: { person: Person; patch: (p: Partial<Person>) => Promise<unknown> }) {
  const { t, canEdit, graph, lang, archiveLang, me } = useApp()
  const at = (key: string) => translate(archiveLang, key)
  const ro = !canEdit
  const compact = useMedia('(max-width: 1024px), (pointer: coarse)')
  const [editingBasics, setEditingBasics] = useState(false)
  const reading = compact && (ro || !editingBasics)
  const dates = useDates()
  // The card itself says when a save fails, with a way to try again.
  const [writer] = useState(() => listWriter({ facts: person.facts, sources: person.sources, tags: person.tags, claims: person.claims }, send, () => {}))
  useEffect(() => writer.sync({ facts: person.facts, sources: person.sources, tags: person.tags, claims: person.claims }), [writer, person.facts, person.sources, person.tags, person.claims])
  /** The person as the next change must see it: lists as last written. */
  const current = (): Person => ({ ...person, claims: writer.get('claims'), sources: writer.get('sources') })
  const change = (patch: ClaimPatch) => writer.merge(patch)
  const saveClaimField = (field: ClaimField) => (v: string) => change(editValue(current(), field, v))
  const patch = writer.write as (p: Partial<Person>) => void
  const edit = writer.edit
  const save = (key: keyof Person) => (v: string) => patch({ [key]: v })
  const [active, setActive] = useState<string | null>(null)
  const [sameAs, setSameAs] = useState<string | null>(null)
  const [freshSource, setFreshSource] = useState<string | null>(null)
  const places = useMemo(() => [...new Set(graph.persons.flatMap((p) => [p.birthPlace, p.deathPlace, ...p.facts.map((f) => f.place)]).concat(graph.unions.map((u) => u.place)).filter(Boolean))].sort().slice(0, 300), [graph])
  // The kinds of fact are data: they stay in the archive's language, whatever the interface reads in.
  const kinds = FACT_KINDS.map((k) => at(k))
  const alive = person.living
  const now = new Date().getFullYear()
  const age = person.birthYear ? (alive ? now : person.deathYear) : null
  const years = person.birthYear && age ? age - person.birthYear : null
  const badOrder = !!(person.birthYear && person.deathYear && person.deathYear < person.birthYear)
  const tooOld = alive && !!person.birthYear && now - person.birthYear > 110
  const f = person.sex === 'F', u = person.sex === 'U'
  const card = summary(person)
  /** A source found on another person's card is the same document: it joins this card too. */
  const attachSource = (source: Source) => {
    if (!writer.get('sources').some((x) => x.id === source.id)) writer.merge({ sources: [...writer.get('sources'), source] })
  }

  const version = (field: ClaimField) => <Versions person={person} field={field} current={current} change={change} attach={attachSource} />
  const vital = (birth: boolean) => {
    const date = birth ? 'birthDate' : 'deathDate'
    const place = birth ? 'birthPlace' : 'deathPlace'
    const placeId = birth ? 'birthPlaceId' : 'deathPlaceId'
    if (reading) {
      const status = !birth && alive ? (u ? t('Living_either') : f ? t('Living_female') : t('Living_male')) : ''
      const text = [status, dates.date(person[date]) || person[date], person[place], !birth && years !== null && years >= 0 && ageWords(years, lang)].filter(Boolean).join(' · ')
      return <>
        <span className="text-ink-soft">{birth ? t('Birth') : alive ? t('Status') : t('Death')}</span>
        <div className="min-w-0" data-vital={date}>
          {text || '—'}
          {person.claims.some(c => c.field === date) && version(date)}
          {person.claims.some(c => c.field === place) && version(place)}
        </div>
      </>
    }
    const prefix = birth ? 'f-birth' : 'f-death'
    return <>
      <span className="flex items-center gap-2 text-ink-soft">{birth ? <Baby size={15} /> : <Cross size={15} />}{birth ? t('Birth') : alive ? t('Status') : t('Death')}</span>
      <div className="min-w-0 flex flex-col gap-1">
        {!birth && <div className="flex flex-wrap items-center gap-x-2">
          <Segmented label={t('Status')} disabled={ro} value={alive ? 'alive' : 'dead'} onChange={(v) => { patch({ living: v === 'alive' }); if (v === 'dead') setTimeout(() => document.getElementById('f-death-date')?.focus(), 80) }} options={[['alive', t(u ? 'Living_either' : f ? 'Living_female' : 'Living_male')], ['dead', t(u ? 'Deceased_either' : f ? 'Deceased_female' : 'Deceased')]]} />
          {years !== null && years >= 0 && <span className="text-ink-soft" title={alive ? t('age') : t('lived')}>{ageWords(years, lang)}</span>}
        </div>}
        {(birth || !alive || person[date] || person[place]) && <>
          <div className="flex flex-wrap items-center gap-1">
            <div className="min-w-0 flex-[1_1_150px]"><DateField accuracyAfter id={prefix + '-date'} readOnly={ro} value={person[date]} placeholder={t(birth ? 'e.g. 1890_comma' : 'e.g. 1950_comma')} onSave={saveClaimField(date)} /></div>
            {version(date)}
          </div>
          <DateHint date={person[date]} field={birth ? 'birth' : 'death'} person={person} onFix={ro ? undefined : saveClaimField(date)} />
          <div className="flex items-baseline gap-1">
            <MapPin size={13} className="mt-1 shrink-0 text-ink-soft" />
            <Field id={prefix + '-place'} suggestions={places} readOnly={ro} value={person[place]} placeholder={t('e.g. Paris')} onSave={saveClaimField(place)} />
            {version(place)}
          </div>
          <PlaceHint text={person[place]} placeId={person[placeId]} onPick={ro ? undefined : (id) => patch({ [placeId]: id })} />
        </>}
      </div>
    </>
  }

  return (
    <div className="@container px-4 pb-5 text-sm break-anywhere [--label:104px]">
      <div className="grid gap-5 @min-[920px]:grid-rows-[auto_1fr] @min-[920px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] max-w-6xl mx-auto">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between">
            <h4 className="text-base font-medium">{t('Basics')}</h4>
            {compact && canEdit && <Button data-test="edit-basics" variant="link" size="sm" onClick={() => setEditingBasics(!editingBasics)}>{reading ? t('Edit') : t('Done')}</Button>}
          </div>
          {(card.documented + card.told + card.conflict > 0) && (
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
              {card.conflict > 0 && <span className="text-destructive"><TriangleAlert size={12} className="me-1 inline -mt-0.5" aria-hidden /> {t('conflicts')}: {card.conflict}</span>}
              {card.documented > 0 && <span className="text-ink-soft">{t('documented')}: {card.documented}</span>}
              {card.told > 0 && <span className="text-ink-soft">{t('by word of mouth')}: {card.told}</span>}
            </p>
          )}

          <div className={cn('grid grid-cols-[var(--label)_minmax(0,1fr)] items-baseline gap-x-2', reading ? 'gap-y-1.5 [--label:80px]' : 'gap-y-3')}>
            <span className="flex gap-2 items-center text-ink-soft"><UserRound size={15} />{t('Sex')}</span>
            <div id="f-sex">
              {ro || reading ? (u ? t('Unknown') : f ? t('Female') : t('Male')) : (
                <Select size="quiet" aria-label={t('Sex')} value={person.sex} onChange={(sex) => patch({ sex: sex as Person['sex'] })}
                  options={[{ value: 'M', label: t('Male') }, { value: 'F', label: t('Female') }, { value: 'U', label: t('Unknown') }]} />
              )}
            </div>
            {vital(true)}
            {vital(false)}
            {(person.otherNames || (!ro && !reading)) && <>
              <span className="flex gap-2 items-center text-ink-soft"><ALargeSmall size={15} />{t('Other names')}</span>
              <Field readOnly={ro || reading} value={person.otherNames} placeholder={t('nickname, baptismal name')} onSave={save('otherNames')} />
            </>}
          </div>

          {badOrder && <p role="alert" className="text-xs text-destructive">{t('Death date is before birth date: check the years')}</p>}
          {tooOld && canEdit && <p className="text-xs text-ink-soft">{t('Over 110 years old.')} <Button variant="link" size="xs" onClick={() => patch({ living: false })}>{t('Mark as deceased')}</Button></p>}

        </div>
        <LifeLine person={person} active={active} setActive={setActive} editor={(fact, i) => (
          <FactRow fact={fact} person={person} kinds={kinds} places={places}
            onChange={(next) => edit('facts', (list) => list.map((x, j) => (j === i ? next : x)))}
            onRemove={() => { setActive(null); edit('facts', (list) => list.filter((_, j) => j !== i)) }} />
        )}>
          {!ro && <AddMenu label={t('Add a fact')} items={[...FACT_KINDS.map((k): [string, string] => [k, t(k)]), ['', t('Other_neuter')]]} onPick={(k) => {
            const id = Math.random().toString(36).slice(2, 10)
            setActive(id)
            edit('facts', (list) => [...list, { id, kind: k && at(k), date: '', place: '', note: '', source: '' }])
          }} />}
        </LifeLine>
        <div className="min-w-0 flex flex-col gap-4">
          {(canEdit || person.claims.some((c) => NAME_LABELS[c.field])) && (
            <section className="border-t border-border pt-3">
              <h4 className="font-medium mb-2">{t('Where the name comes from')}</h4>
              <div className="grid grid-cols-[var(--label)_minmax(0,1fr)_auto] gap-x-2 gap-y-1 items-center">
                {NAME_FIELDS.filter((f) => person[f as keyof Person] || versions(person, f).length).map((f) => (
                  <Fragment key={f}>
                    <span className="text-ink-soft">{t(NAME_LABELS[f]!)}</span>
                    <span>{String(person[f as keyof Person] ?? '')}</span>
                    <span className="max-w-24">{version(f)}</span>
                  </Fragment>
                ))}
              </div>
            </section>
          )}

          {(person.sources.length > 0 || !ro) && (
            <section className="flex flex-col gap-1.5">
              <h4 id="f-sources" tabIndex={-1} className="flex items-center gap-2 border-t border-border pt-3 text-base font-medium"><BookOpen size={16} />{t('Sources_plural')} · {person.sources.length}</h4>
              {person.sources.map((source, i) => (
                <SourceRow
                  key={source.id || i}
                  source={source}
                  readOnly={ro}
                  fresh={freshSource === source.id}
                  onChange={(next) => edit('sources', (list) => list.map((x, j) => (j === i ? next : x)))}
                  onRemove={() => edit('sources', (list) => list.filter((_, j) => j !== i))}
                />
              ))}
              {!ro && <AddMenu label={t('Add a source')} items={SOURCE_KINDS.map((k): [string, string] => [k, k ? t(k) : t('Another source')])} onPick={(k) => { const id = Math.random().toString(36).slice(2, 10); setFreshSource(id); edit('sources', (list) => [...list, { id, title: k && t(k), ref: '', page: '', url: '', reliability: SOURCE_RELIABILITY[k] ?? 'copy' }]) }} />}
            </section>
          )}

          {!ro && alive && !me.guest && <ContactsBlock personId={person.id} />}
          {(!ro || person.keepPrivate || shownTags(person.tags).length > 0) && (
            <Disclosure level="section" className="border-t border-border pt-3" title={<span className="inline-flex items-center gap-2"><ActionIcon action="settings" size={16} />{t('Card settings')}</span>}>
              <div className="mt-3 flex flex-col gap-3">
                {!ro && !alive && <SwitchRow title={t('Hide from readers')} description={t('Only editors will see the card, its pages and stories, as with the living.')} checked={!!person.keepPrivate} onChange={(on) => patch({ keepPrivate: on })} />}

                {ro && person.keepPrivate && <p className="text-xs text-ink-soft">{t('Hidden from readers')}</p>}

                {(shownTags(person.tags).length > 0 || !ro) && (
                  <section className="flex flex-col gap-1.5">
                    <h4 className="text-base font-medium">{t('Groups')}</h4>
                    {!ro && <p className="text-xs text-ink-soft">{t('For example, the father\'s side. Shows people together.')}</p>}
                    <div className="flex flex-wrap gap-1.5 items-center">
                      {shownTags(person.tags).map((tag) => (
                        <span key={tag} className="flex items-center gap-0.5 rounded-2xl bg-muted pl-2.5 pr-0.5 min-h-6 text-xs break-anywhere min-w-0">
                          {tag}
                          {!ro && <CloseButton size="inline" action="remove" label={`${t('Remove')}: ${tag}`} className="size-6 text-ink-faint hover:text-destructive" onClick={() => edit('tags', (list) => list.filter((x) => x !== tag))} />}
                        </span>
                      ))}
                      {!ro && <TagInput existing={person.tags} onAdd={(tag) => edit('tags', (list) => [...list, tag])} />}
                    </div>
                  </section>
                )}

              </div>
            </Disclosure>
          )}
          {!ro && (
            <PersonPopover onPick={setSameAs} exclude={[person.id]}>
              <Button type="button" variant="link" size="xs" className="self-start" data-warm="merge">{t('Merge with another card…')}</Button>
            </PersonPopover>
          )}
        </div>
      </div>
      {sameAs && <MergeDialog a={person.id} b={sameAs} onClose={() => setSameAs(null)} />}
    </div>
  )
}
