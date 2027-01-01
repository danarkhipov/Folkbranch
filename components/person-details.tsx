'use client'
// The details tab of a card: basics, the life's facts, where the name comes from, sources, contacts and settings.
import { may } from '@/lib/access/policy'
import { isLiving } from '@/lib/life'
import { lazyPart } from './lazy'
import { FRAMES } from './window-frames'
import { Fragment, useMemo, useState } from 'react'
import { BookOpen, ContactRound, Merge } from 'lucide-react'
import { useApp } from '@/lib/client'
import { translate } from '@/lib/i18n'
import { NAME_FIELDS, versions } from '@/lib/claims'
import type { ClaimField, Person } from '@/lib/types'
import { PersonPopover } from './person-pickers'
import { ContactsBlock } from './person-extras'
import { LifeLine } from './person-life'
import { AddMenu } from './person-fields'
import { PagedList } from '@/components/ui/paged-list'
import { Button } from '@/components/ui/button'
import { FACT_KINDS, FactRow } from './person-facts'
import { SOURCE_KINDS, SOURCE_RELIABILITY, SourceRow } from './person-sources'
import { FIELD_LABELS, Versions } from './person-versions'
import { Basics } from './person-basics'
import { CardSettings } from './person-card-settings'
import type { CardWriter } from './use-card-writer'

const MergeDialog = lazyPart(() => import('./merge-dialog').then((m) => m.MergeDialog), { rank: 17, name: 'merge', frame: FRAMES.merge })

export function Details({ person, card }: { person: Person; card: CardWriter }) {
  const { t, canEdit, graph, archiveLang, me } = useApp()
  const at = (key: string) => translate(archiveLang, key)
  const ro = !canEdit
  const { current, change, edit, attachSource } = card
  const [active, setActive] = useState<string | null>(null)
  const [sameAs, setSameAs] = useState<string | null>(null)
  const [activeSource, setActiveSource] = useState<string | number | null>(null)
  const sourceIndex = person.sources.findIndex((s, i) => (s.id || i) === activeSource)
  const places = useMemo(() => [...new Set(graph.persons.flatMap((p) => [p.birthPlace, p.deathPlace, ...p.facts.map((f) => f.place)]).concat(graph.unions.map((u) => u.place)).filter(Boolean))].sort().slice(0, 300), [graph])
  // The kinds of fact are data: they stay in the archive's language, whatever the interface reads in.
  const kinds = FACT_KINDS.map((k) => at(k))
  const alive = isLiving(person)
  const version = (field: ClaimField) => <Versions person={person} field={field} current={current} change={change} attach={attachSource} />
  return (
    <div className="@container px-4 pb-5 text-sm break-anywhere [--label:104px]">
      <div className="grid gap-5 @min-[920px]:grid-rows-[auto_1fr] @min-[920px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] max-w-6xl mx-auto">
        <Basics person={person} card={card} version={version} places={places} />
        <LifeLine person={person} active={active} setActive={setActive} editor={(fact, i) => (
          <FactRow fact={fact} person={person} kinds={kinds} places={places} onDone={() => setActive(null)}
            onChange={(update) => edit('facts', list => list.map((x, j) => (fact.id ? x.id === fact.id : j === i) ? update(x) : x))}
            onRemove={() => { setActive(null); edit('facts', (list) => list.filter((x, j) => fact.id ? x.id !== fact.id : j !== i)) }} />
        )}>
          {!ro && <AddMenu label={t('Add a fact')} items={[...FACT_KINDS.map((k): [string, string] => [k, t(k)]), ['', t('Other_neuter')]]} onPick={(k) => {
            const id = Math.random().toString(36).slice(2, 10)
            setActive(id)
            edit('facts', (list) => [...list, { id, kind: k && at(k), date: '', place: '', note: '', source: '' }])
          }} />}
        </LifeLine>
        <div className="min-w-0 flex flex-col gap-4">
          {(canEdit || person.claims.some((c) => NAME_FIELDS.includes(c.field))) && (
            <section className="border-t border-border pt-3">
              <h4 className="mb-2 flex items-center gap-2 text-base font-medium"><ContactRound size={16} aria-hidden />{t('Where the name comes from')}</h4>
              <div className="grid grid-cols-[min(32%,var(--label))_minmax(0,1fr)_auto] gap-x-2 gap-y-2 items-center">
                {NAME_FIELDS.filter((f) => person[f as keyof Person] || versions(person, f).length).map((f) => (
                  <Fragment key={f}>
                    <span className="text-ink-soft">{t(FIELD_LABELS[f])}</span>
                    <span>{String(person[f as keyof Person] ?? '')}</span>
                    <span className="max-w-24 min-w-0">{version(f)}</span>
                  </Fragment>
                ))}
              </div>
            </section>
          )}

          {(person.sources.length > 0 || !ro) && (
            <section className="flex flex-col gap-1.5">
              <h4 id="f-sources" tabIndex={-1} className="flex items-center gap-2 border-t border-border pt-3 text-base font-medium"><BookOpen size={16} />{t('Sources_plural')} · {person.sources.length}</h4>
              <PagedList pinned={sourceIndex} items={person.sources} label={t('Sources_plural')}
                className="divide-y divide-border" text={s => [s.title, s.ref, s.page, s.url, s.date, s.record, s.transcription].join(' ')}>{(source, i) => (
                <SourceRow
                  key={source.id || i}
                  source={source}
                  readOnly={ro}
                  fresh={i === sourceIndex && !source.ref && !source.url && !source.transcription}
                  editing={i === sourceIndex}
                  onEditing={open => setActiveSource(open ? source.id || i : null)}
                  onChange={(patch) => edit('sources', list => list.map((x, j) => (source.id ? x.id === source.id : j === i) ? { ...x, ...patch } : x))}
                  onRemove={() => { setActiveSource(null); edit('sources', (list) => list.filter((x, j) => source.id ? x.id !== source.id : j !== i)) }}
                />
              )}</PagedList>
              {!ro && <AddMenu label={t('Add a source')} items={SOURCE_KINDS.map((k): [string, string] => [k, k ? t(k) : t('Another source')])} onPick={(k) => { const id = Math.random().toString(36).slice(2, 10); setActiveSource(id); edit('sources', (list) => [...list, { id, title: k && t(k), ref: '', page: '', url: '', reliability: SOURCE_RELIABILITY[k] ?? 'copy' }]) }} />}
            </section>
          )}

          {alive && may(me, 'contact.edit') && <ContactsBlock key={person.id} personId={person.id} />}
          <CardSettings person={person} card={card} />
          {!ro && (
            <PersonPopover onPick={setSameAs} exclude={[person.id]}>
              <Button type="button" variant="link" leading={Merge} className="gap-2 self-start" data-warm="merge">{t('Merge with another card…')}</Button>
            </PersonPopover>
          )}
        </div>
      </div>
      {sameAs && <MergeDialog a={person.id} b={sameAs} onClose={() => setSameAs(null)} />}
    </div>
  )
}
