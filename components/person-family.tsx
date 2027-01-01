'use client'
import { IconButton } from '@/components/ui/icon-button'
import { useMemo, useRef } from 'react'

import { saveRelation, savePersonFields, apiMade, useApp, useWrite } from '@/lib/client'
import { lifeYears, personName, type Certainty, type ParentLink, type Person, type Union, type UnionEnd, unionEnd } from '@/lib/types'
import { Mini } from './person-pickers'
import { useLinkCheck } from './use-link-check'
import { Field, CERTAINTY, DateField, Segmented } from './person-fields'
import { Baby, Heart, UsersRound, GitFork } from 'lucide-react'
import { PagedList } from '@/components/ui/paged-list'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { CheckRow } from '@/components/ui/checkbox'
import { ActionButton } from '@/components/ui/action-button'

const icons = { Parents: GitFork, Spouses: Heart, Children: Baby, Siblings: UsersRound }

/** Build portraits, relationship descriptions and controls only for the visible rows. */
function Relatives<T>({ owner, title, items, identify, row, add }: {
  owner: string; title: keyof typeof icons; items: T[]; identify: (item: T) => string; row: (item: T) => React.ReactNode
  add?: ['parent' | 'spouse' | 'child', string]
}) {
  const { t, byId, canEdit, quickAdd } = useApp()
  if (!canEdit && !items.length) return null
  const heading = t(title)
  const Icon = icons[title]
  return (
    <section className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2 mb-1">
        <h4 className="flex items-center gap-2 text-base font-medium"><Icon size={16} className="text-ink-soft" aria-hidden />{heading}</h4>
        {canEdit && add && <ActionButton action="add" size="xs" variant="ghost" onClick={() => quickAdd(add[0], owner)}>{t(add[1])}</ActionButton>}
      </div>
      <PagedList items={items} label={heading} placeholder={t('Search by name…')} className="divide-y divide-border/70" text={item => {
        const p = byId.get(identify(item))
        return !p ? '' : p.hidden ? t('Living relative') : personName(p)
      }}>{row}</PagedList>
    </section>
  )
}

export function FamilyTab({ person }: { person: Person }) {
  const app = useApp()
  const { t, family, byId, graph, canEdit, focus, lang, dates, notify, undoEntry } = app
  const check = useLinkCheck()
  // One small press takes a link away, so it can be given back at once from the note it leaves.
  const remove = useWrite(async ({ type, id }: { type: string; id: string }) => {
    const { historyId } = await apiMade(`relations/${type}/${id}`, { method: 'DELETE' })
    notify(t('Link removed'), historyId ? [{ label: t('Restore'), run: () => void undoEntry(historyId) }] : [])
  })
  const setCertainty = useWrite(({ link, patch }: { link: ParentLink; patch: Partial<ParentLink> }) => saveRelation(link, patch), [], undefined, { outbox: true })
  const parents = graph.parentChild.filter((l) => l.childId === person.id)
  const children = graph.parentChild.filter((l) => l.parentId === person.id)
  const unions = graph.unions.filter((u) => u.aId === person.id || u.bId === person.id)
  const siblings = [...new Set((family.parents.get(person.id) ?? []).flatMap((p) => family.children.get(p) ?? []))].filter((s) => s !== person.id)

  const chip = (id: string, onRemove?: () => void, extra?: React.ReactNode, saysRelation = false) => {
    const p = byId.get(id)
    if (!p) return null
    const label = p.hidden ? t('Living relative') : personName(p) || t('Untitled')
    const years = [!p.hidden && lifeYears(p, '?', undefined, dates), saysRelation && family.relation(person.id, id, lang)?.label].filter(Boolean).join(' · ')
    // One row per relative, the same height in every row: the face, the name over the years (a name too long for the row is cut
    // with an ellipsis, the whole of it in the title), then the relationship and the remove button at their own size; on a
    // phone the relationship drops under the name, always in the same place.
    return (
      <div key={id} className={`relative-row ${extra ? 'has-link-fields' : ''} group flex w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1.5 rounded-control px-2 py-1.5 min-h-14 hover:bg-muted/60 focus-within:bg-muted/60`} data-relative-row title={[label, years].filter(Boolean).join(', ')}>
        <Button variant="bare" className="flex flex-[1_1_12rem] items-center gap-2.5 min-w-0 text-left" onClick={() => focus(id, { center: true })}>
          <Mini person={p} size={36} />
          <span className="flex min-w-0 flex-1 flex-col leading-snug">
            <span className="truncate font-medium" data-row-name>{label}</span>
            {years && <span className="truncate text-xs text-ink-faint">{years}</span>}
          </span>
        </Button>
        <div className="relative-controls ms-auto flex min-w-0 max-w-full items-center gap-x-1">
          {extra}
          {canEdit && onRemove && <IconButton className="unlink-relative" action="unlink" size="xs" title={t('Remove relation')} aria-label={`${t('Remove relation')}: ${label}`} onClick={onRemove} />}
        </div>
      </div>
    )
  }
  const kindToggle = (l: ParentLink, female: boolean, stepWord = 'step') => canEdit && (
    <>
      <Select size="quiet" className="min-w-0" title={t('Relationship')} aria-label={t('Relationship')} value={l.kind} onChange={async (kind) => {
        const link = graph.parentChild.find((x) => x.id === l.id)
        if (kind === 'birth' && l.kind !== 'birth' && link && !(await check([{ type: 'parent', parentId: link.parentId, childId: link.childId }], { without: [l.id] }))) return
        setCertainty.mutate({ link: l, patch: { kind: kind as ParentLink['kind'] } })
      }} options={(['birth', 'adopted', 'foster', 'step'] as const).map(k => ({ value: k, label: t(k === 'birth' ? (female ? 'birth_feminine' : 'birth_masculine') : k === 'adopted' ? (female ? 'adopted' : 'adopted_masculine') : k === 'foster' ? 'foster' : stepWord) }))} />
      <Select size="quiet" className="min-w-0" title={t('Certainty')} aria-label={t('Certainty')} value={l.certainty}
        onChange={certainty => setCertainty.mutate({ link: l, patch: { certainty: certainty as Certainty } })}
        options={(Object.keys(CERTAINTY) as Certainty[]).map(c => ({ value: c, label: t(CERTAINTY[c]) }))} />
    </>
  )
  const save = useWrite((patch: Partial<Person>) => savePersonFields(person, patch), [], undefined, { outbox: true })
  // "None" known is different from "none recorded": said here, and the review stops asking.
  const none = (key: 'noChildren' | 'neverMarried', label: string, empty: boolean) => (!empty && !person[key] ? null : canEdit
    ? <CheckRow className="mb-4 -mt-2 text-ink-soft" checked={!!person[key]} onChange={(e) => save.mutate({ [key]: e.target.checked })} label={t(label)} />
    : person[key] ? <p className="mb-4 -mt-2 text-ink-soft">{t(label)}</p> : null)
  return (
    <div className="px-4 py-4 text-sm">
      <Relatives owner={person.id} title="Parents" items={parents} identify={l => l.parentId}
        add={parents.filter(l => l.kind === 'birth').length < 2 ? ['parent', 'Add parent'] : undefined}
        row={l => chip(l.parentId, () => remove.mutate({ type: 'parent', id: l.id }), kindToggle(l, byId.get(l.parentId)?.sex === 'F'))} />
      <Relatives owner={person.id} title="Spouses" items={unions} identify={u => u.aId === person.id ? u.bId : u.aId} add={['spouse', 'Add spouse']} row={u => (
        <div key={u.id} className="@container flex w-full min-w-0 flex-col gap-2 pt-3 pb-4 first:pt-0 last:pb-0">
          {chip(u.aId === person.id ? u.bId : u.aId, () => remove.mutate({ type: 'union', id: u.id }), undefined, true)}
          <UnionDetails union={u} />
        </div>
      )} />
      {none('neverMarried', person.sex === 'F' ? 'Never married_female' : 'Never married', !unions.length)}
      <Relatives owner={person.id} title="Children" items={children} identify={l => l.childId} add={['child', 'Add child']}
        row={l => chip(l.childId, () => remove.mutate({ type: 'parent', id: l.id }), kindToggle(l, byId.get(l.childId)?.sex === 'F', 'stepchild'))} />
      {none('noChildren', 'Had no children', !children.length)}
      {siblings.length > 0 && <Relatives owner={person.id} title="Siblings" items={siblings} identify={s => s} row={s => chip(s, undefined, undefined, true)} />}
    </div>
  )
}

/** The marriage itself: which kind, when it began and ended, where. */
function UnionDetails({ union: u }: { union: Union }) {
  const { t, canEdit, graph, confirm } = useApp()
  const edit = useWrite((patch: Partial<Union>) => saveRelation(u, patch), [], undefined, { outbox: true })
  const previous = useRef('')
  const cleared = useRef(false)
  const status = async (next: string) => {
    if (next !== 'together') {
      const restore = cleared.current || !u.endDate
      cleared.current = false
      edit.mutate({ endKind: next as UnionEnd, ...(restore ? { endDate: previous.current || '?' } : {}) })
      return
    }
    if (u.endDate && u.endDate !== '?') {
      if (!await confirm(t('Clear the end date?'), t('Clear'), u.endDate)) return
      previous.current = u.endDate
    }
    cleared.current = true
    edit.mutate({ endKind: '', endDate: '' })
  }
  const ro = !canEdit
  // "?" keeps an ended union whose date nobody knows.
  const ended = unionEnd(u) !== ''
  const places = useMemo(() => [...new Set(graph.persons.flatMap((p) => [p.birthPlace, p.deathPlace]).concat(graph.unions.map((x) => x.place)).filter(Boolean))].sort().slice(0, 300), [graph])
  if (ro && !u.startDate && !u.endDate && !u.place) return null
  return (
    <div className="grid w-full grid-cols-[min(25%,7rem)_minmax(0,1fr)] items-center justify-items-start gap-x-3 gap-y-2 px-2 break-anywhere [&>span.text-ink-soft]:text-xs">
      <span className={ro ? 'text-ink-soft' : 'text-ink-soft @max-[420px]:col-span-2'}>{t('Union')}</span>
      <Segmented fill className="@max-[420px]:col-span-2" label={t('Union')} disabled={ro} value={u.kind} onChange={(kind) => edit.mutate({ kind })} options={[['marriage', t('Marriage')], ['civil', t('Unregistered')]]} />
      <span className="text-ink-soft">{t('Began')}</span>
      <DateField accuracyAfter label={t('Began')} readOnly={ro} value={u.startDate} placeholder={t('e.g. 1945')} onSave={(startDate) => edit.mutate({ startDate })} />
      <span className="text-ink-soft">{t('Place')}</span>
      <Field label={t('Place')} suggestions={places} readOnly={ro} value={u.place} placeholder={t('e.g. Paris')} onSave={(place) => edit.mutate({ place })} />
      {!ro && (
        <>
          <span className="col-span-2 mt-1 text-ink-soft">{t('Union status')}</span>
          <Segmented fill className="col-span-2" label={t('Union status')} value={unionEnd(u) || 'together'} onChange={status} options={[['together', t('together')], ['separated', t('separated')], ['divorced', t('divorced')], ['widowed', t('widowed')]]} />
        </>
      )}
      {ended && (
        <>
          <span className="text-ink-soft">{t('Ended')}</span>
          <DateField accuracyAfter label={t('Ended')} readOnly={ro} value={u.endDate === '?' ? '' : u.endDate} placeholder={ro ? t('date unknown') : t('e.g. 1960')} onSave={(endDate) => edit.mutate({ endDate: endDate || '?' })} />
        </>
      )}
    </div>
  )
}
