'use client'
import { Fragment, useState } from 'react'
import { Notice } from './ui/notice'
import { ContactRound, Replace, UserRoundMinus, UserRoundPlus, Users } from 'lucide-react'
import { useApp, useDates, useWords } from '@/lib/client'
import { isPrivate } from '@/lib/life'
import { translate } from '@/lib/i18n'
import { fieldsFor, firstRole, ROLES } from '@/lib/fact-kinds'
import { personName, type Fact, type FactPerson, type Person } from '@/lib/types'
import { Mini } from './person-mini'
import { ActionButton } from './ui/action-button'
import { PersonPopover } from './person-pickers'
import { DateHint, PlaceHint } from './person-extras'
import { Field } from './person-fields'
import { Select } from '@/components/ui/select'
import { IconButton } from '@/components/ui/icon-button'
import { Button } from '@/components/ui/button'

type EditFact = (update: (latest: Fact) => Fact) => void

/** Each field saves on blur, applying only its own change to the last written fact. */
export function FactRow({ fact, person, kinds, places, onChange, onRemove, onDone }: {
  fact: Fact; person: Person; kinds: string[]; places: string[]; onChange: EditFact; onRemove: () => void; onDone: () => void
}) {
  const { t, archiveLang } = useWords()
  const fmt = useDates()
  const [ambiguous, setAmbiguous] = useState(false)
  const [dating, setDating] = useState(false)
  const [placing, setPlacing] = useState(false)
  const extra = fieldsFor(fact.kind, (key) => translate(archiveLang, key))
  const patch = (value: Partial<Fact>) => onChange(current => ({ ...current, ...value }))
  const saveDate = (text: string) => {
    const date = text.trim() ? fmt.store(text.trim()) : ''
    setAmbiguous(date === null)
    if (date !== null && date !== fact.date) patch({ date })
  }
  return (
    <div data-fact-editor="" className="group relative rounded-md border border-border p-3 flex flex-col gap-3 min-w-0">
      <div className="pe-8 font-medium"><Field value={fact.kind} autoFocus={!fact.kind} placeholder={t('What happened')} suggestions={kinds} onSave={kind => patch({ kind })} /></div>
      <div className="grid grid-cols-[min(32%,var(--label))_minmax(0,1fr)] gap-x-3 gap-y-2.5 items-baseline text-ink-soft [&>div]:text-ink">
        <span>{t('When')}</span>
        <div>
          <Field value={fmt.date(fact.date)} autoFocus={!!fact.kind} label={t('When')} placeholder={t('e.g. 1912')} onEditing={active => { setDating(active); if (active) setAmbiguous(false) }} onSave={saveDate} />
          {ambiguous && <Notice>{t('This date can be read two ways')}</Notice>}
          {!dating && <DateHint date={fact.date} field="fact" person={person} what={fact.kind} onFix={date => { setAmbiguous(false); patch({ date }) }} />}
        </div>
        <span>{t('Where')}</span>
        <div>
          <Field value={fact.place} suggestions={places} label={t('Where')} placeholder={t('e.g. Paris')} onEditing={setPlacing} onSave={place => patch({ place })} />
          {!placing && <PlaceHint text={fact.place} placeId={fact.placeId} onPick={placeId => patch({ placeId })} />}
        </div>
        {extra.map((k) => (
          <Fragment key={k}>
            <span>{t(k)}</span>
            <div><Field value={fact.fields?.[k] ?? ''} placeholder={t(k)} onSave={value => onChange(current => ({ ...current, fields: { ...current.fields, [k]: value } }))} /></div>
          </Fragment>
        ))}
        <span>{t('Note')}</span>
        <div><Field address value={fact.note} label={t('Note')} placeholder={t('details')} onSave={note => patch({ note })} /></div>
        <span>{t('Source')}</span>
        <div><Field address value={fact.source ?? ''} label={t('Source')} placeholder={t('document, archive, who told it')} onSave={source => patch({ source })} /></div>
      </div>
      <People fact={fact} onChange={onChange} />
      <ActionButton action="confirm" withIcon size="sm" variant="secondary" className="self-end" onClick={() => { if (!ambiguous) onDone() }}>{t('Done')}</ActionButton>
      <RowRemove onRemove={onRemove} />
    </div>
  )
}

/** Godparents, witnesses, the priest: each has a role and either a card or a written name. */
function People({ fact, onChange }: { fact: Fact; onChange: EditFact }) {
  const { t, byId, confirm } = useApp()
  const list = fact.people ?? []
  const update = (edit: (people: FactPerson[]) => FactPerson[]) => onChange(current => ({ ...current, people: edit(current.people ?? []) }))
  // After a removal the following participant can occupy this index until the row redraws.
  const changeAt = (i: number, edit: (people: FactPerson[]) => FactPerson[]) => update(people =>
    people.length < list.length || people[i]?.personId !== list[i].personId ? people : edit(people))
  const set = (i: number, patch: Partial<FactPerson>) => changeAt(i, people => people.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const roles = [...new Set([...ROLES.map((r) => t(r)), ...list.map((x) => x.role)])].map((r) => ({ value: r, label: r }))
  return (
    <section className="border-t border-border pt-2" aria-label={t('Participants')}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {!!list.length && <h5 className="inline-flex items-center gap-2 font-medium"><Users size={15} aria-hidden />{t('Participants')}</h5>}
        <Button type="button" variant="link" className="gap-1.5" leading={UserRoundPlus}
          onClick={() => update(people => [...people, { personId: null, name: '', role: firstRole(fact.kind, t) }])}>{t('Add participant')}</Button>
      </div>
      <div className="divide-y divide-border">
        {list.map((x, i) => {
          const card = x.personId ? byId.get(x.personId) : null
          const name = card && !card.hidden ? personName(card) : x.name
          // Older cards saved a copy of the linked name. Without its link the reader mask no longer protects it.
          const protectedName = x.personId && x.name && (!card || card.hidden || isPrivate(card))
          const pick = async (personId: string) => {
            const next = byId.get(personId)
            if (personId === x.personId || !next || next.hidden) return
            if (protectedName && !await confirm(t('Replace the recorded name as well?'), t('Change card'), t('The previous name remains private and will be removed from this entry.'))) return
            set(i, protectedName ? { personId, name: personName(next) } : { personId })
          }
          return (
            <div key={i} role="group" aria-label={name || t('Participant')} className="pt-2 pb-2 last:pb-0">
              <div className="flex flex-wrap gap-x-3 gap-y-2 items-center">
                <div className="min-w-0 flex-[1_1_10rem] font-medium">
                  {card ? <span className="flex items-center gap-2">
                    {!card.hidden && <Mini person={card} size={28} />}
                    <span className="min-w-0">{name || t('Untitled')}</span>
                  </span> : <Field value={x.name} placeholder={t('Name as in the record')} onSave={name => set(i, { name })} />}
                </div>
                <Select size="sm" className="w-auto max-w-full" aria-label={t('Role')} value={x.role} onChange={(role) => set(i, { role })} options={roles} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1">
                <PersonPopover onPick={pick}>
                  <Button type="button" variant="link" size="sm" className="gap-1.5" leading={card ? Replace : ContactRound}>{card ? t('Change card') : t('Choose a card')}</Button>
                </PersonPopover>
                {x.personId && !protectedName && <ActionButton type="button" action="unlink" variant="link" size="sm" className="gap-1.5"
                  onClick={() => set(i, { personId: null })}>{t('Unlink their card')}</ActionButton>}
                <Button type="button" variant="link" size="sm" className="gap-1.5 text-ink hover:text-destructive" leading={UserRoundMinus}
                  onClick={() => changeAt(i, people => people.filter((_, j) => j !== i))}>{t('Remove participant')}</Button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** Only on hover where there is hover; a finger always sees it. */
export function RowRemove({ onRemove }: { onRemove: () => void }) {
  return <IconButton action="delete" size="xs" reveal className="absolute right-0.5 top-0.5" onClick={onRemove} />
}

/** Common kinds of fact, one click each, so the same wording is reused and GEDCOM gets its tags. */
export const FACT_KINDS = ['Occupation', 'Residence', 'Education', 'Christening', 'Military service', 'Service_daemon', 'Award', 'Wound', 'Captivity', 'Move', 'Estate', 'Title', 'Membership', 'Languages', 'Physical description', 'Religion', 'Nationality', 'Burial', 'Cause of death']
