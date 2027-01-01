'use client'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Baby, Cross, Heart, Users, CalendarDays, MapPin, BookOpen, Route } from 'lucide-react'
import { useApp, useDates } from '@/lib/client'
import { foldText } from '@/lib/util/fold'
import { ageWords } from '@/lib/names'
import { lifeStops, unplacedStops } from '@/lib/places'
import { personName, yearOf, type Person, type Fact, type FactPerson } from '@/lib/types'
import { Button } from './ui/button'
import { IconButton } from './ui/icon-button'
import { SearchField } from './ui/search-field'
import { Select } from './ui/select'
import { ReadText } from './person-fields'
import { PlaceMap } from './place-map'
import { lifeEvents, type LifeEvent } from '@/lib/family-dates'
import { usePlaces } from './places-tab'
/** Someone at the event: a card to open when there is one, otherwise the name as the record gives it. */
function Participant({ person }: { person: FactPerson }) {
  const { t, byId, focus } = useApp()
  const card = person.personId ? byId.get(person.personId) : null
  const name = (card && !card.hidden && personName(card)) || person.name
  return (
    <span className="break-anywhere">
      <span className="text-ink-soft">{t(person.role)}:</span>{' '}
      {card ? <Button variant="link" size="sm" className="min-h-0 text-inherit" onClick={() => focus(card.id, { center: true })}>{name}</Button> : name}
    </span>
  )
}

/** A life in order, read from the card and the family, so nothing has to be written twice. */
export function LifeLine({ person, active, setActive, editor, children }: {
  person: Person
  active: string | null
  setActive: (id: string | null) => void
  editor: (fact: Fact, index: number) => ReactNode
  children: ReactNode
}) {
  const { t, graph, byId, focus, canEdit, lang } = useApp()
  const d = useDates()
  const { data: places = [] } = usePlaces()
  const [map, setMap] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const top = useRef<HTMLElement>(null)
  const events = useMemo(() => {
    const rows: Omit<LifeEvent, 'year'>[] = lifeEvents(person, graph)
    person.facts.forEach((f, factIndex) => {
      if (yearOf(f.date) === null) rows.push({ factIndex, kind: 'fact', date: f.date, title: f.kind, note: f.note, place: f.place, age: null, otherId: null })
    })
    return rows.map((e, index) => {
      const fact = e.factIndex === undefined ? undefined : person.facts[e.factIndex]
      const key = fact ? fact.id || 'legacy-' + e.factIndex : 'family-' + index
      const title = fact ? fact.kind || t('Event') : t(e.title)
      const date = d.date(e.date) || e.date || t('Undated')
      const people = fact?.people?.map(x => {
        const card = x.personId ? byId.get(x.personId) : null
        return [x.role, x.name, card && !card.hidden ? personName(card) : ''].join(' ')
      }) ?? []
      const text = foldText([date, e.date, title, e.note, e.place, fact?.source, ...Object.values(fact?.fields ?? {}), ...people].join(' '))
      return { ...e, key, title, date, fact, text, undated: yearOf(e.date) === null }
    })
  }, [person, graph, d, t, byId])
  const terms = foldText(query).split(' ').filter(Boolean)
  const matches = events.filter(e => (filter === 'all' || (filter === 'fact' ? e.fact : filter === 'family' ? e.otherId : e.undated)) && terms.every(word => e.text.includes(word)))
  const count = 25
  const start = Math.min(page, Math.max(0, Math.ceil(matches.length / count) - 1)) * count
  const visible = matches.slice(start, start + count)
  // The open row survives filtering, paging, and a date change which moves it to another page.
  const editing = canEdit && active ? events.find(e => e.fact && e.key === active) : undefined
  if (editing && !visible.includes(editing)) visible.unshift(editing)
  const turn = (delta: number) => {
    setPage(start / count + delta)
    top.current?.scrollIntoView({ block: 'start' })
  }
  const pages = matches.length > count && (
    <div className="flex items-center justify-end gap-2 text-xs text-ink-soft tabular-nums">
      <IconButton action="previous" size="sm" aria-label={t('Previous page')} disabled={!start} onClick={() => turn(-1)} />
      <span role="status">{start + 1}–{Math.min(start + count, matches.length)} / {matches.length}</span>
      <IconButton action="next" size="sm" aria-label={t('Next page')} disabled={start + count >= matches.length} onClick={() => turn(1)} />
    </div>
  )
  // The stops the little map cannot draw (a place the archive has no point for), with the reason.
  const unplaced = useMemo(() => unplacedStops(person, graph, places), [person, graph, places])
  const marks = useMemo(() => lifeStops(person, graph, places).map((s, i) => {
    const other = s.withId ? byId.get(s.withId) : undefined
    return { id: `${s.place.id}:${i}`, lat: s.place.lat, lon: s.place.lon, title: s.place.name, note: [t(s.what), d.date(s.date)].filter(Boolean).join(', '), people: other ? [{ id: other.id, name: personName(other) }] : [] }
  }), [person, graph, places, byId, t, d])
  if (!canEdit && !events.length) return null
  return (
    <section ref={top} data-timeline="" className="min-w-0 border-t border-border pt-3 @min-[920px]:row-span-2 @min-[920px]:border-t-0 @min-[920px]:border-s @min-[920px]:ps-5 @min-[920px]:pt-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h4 className="inline-flex items-center gap-2 font-medium text-base"><CalendarDays size={16} aria-hidden />{t('Life in order')} <span className="text-ink-soft">{events.length}</span></h4>
        {children}
      </div>
      {(events.length > 10 || query || filter !== 'all') && (
        <div className="my-2 grid grid-cols-[minmax(0,1fr)_minmax(7rem,42%)] gap-2 items-center">
          <SearchField aria-label={t('Search events')} placeholder={t('Search events')} value={query} onValueChange={value => { setQuery(value); setPage(0) }} />
          <Select size="sm" aria-label={t('Filter')} value={filter} onChange={v => { setFilter(v); setPage(0) }} options={[
            { value: 'all', label: t('Show all') }, { value: 'fact', label: t('Facts') },
            { value: 'family', label: t('Family') }, { value: 'undated', label: t('Undated') },
          ]} />
        </div>
      )}
      {!matches.length && events.length > 0 && <p className="text-ink-soft">{t('Nothing found.')}</p>}
      {pages}
      <ol className="mt-2">
        {visible.map(e => {
          const Icon = { birth: Baby, death: Cross, child: Users, union: Heart, fact: CalendarDays }[e.kind]
          const f = e.fact
          if (canEdit && f && e.key === active && e.factIndex !== undefined) return (
            <li key={e.key} className="py-2">
              {editor(f, e.factIndex)}
            </li>
          )
          return (
            <li key={e.key} className="grid grid-cols-[min(31%,7rem)_24px_minmax(0,1fr)] gap-2">
              <div className="text-end py-2 tabular-nums" title={e.date === t('Undated') ? t('Date unknown') : undefined}>{e.date}
                {e.age !== null && <div className="text-xs text-ink-soft">{ageWords(e.age, lang)}</div>}
              </div>
              <div className="relative flex justify-center pt-2 before:absolute before:inset-y-0 before:border-s before:border-border">
                <span className="relative grid place-items-center rounded-full size-6 bg-secondary text-ink-soft"><Icon size={14} aria-hidden /></span>
              </div>
              <div className="min-w-0 py-2">
                {canEdit && f && <IconButton action="edit" size="xs" className="float-end" aria-label={t('Edit') + ' · ' + e.title} onClick={() => setActive(e.key)} />}
                <span className="font-medium">{e.title}</span>{e.note && ' · '}
                {e.otherId ? <Button variant="link" size="sm" className="min-h-0 text-inherit whitespace-normal" onClick={() => focus(e.otherId!, { center: true })}>{e.note}</Button> : <ReadText value={e.note} />}
                {f && !e.place && <div className="text-xs text-ink-soft">{t('Place unknown')}</div>}
                {e.place && <div className="text-ink-soft"><MapPin size={12} className="inline me-1" /><ReadText value={e.place} /></div>}
                {Object.entries(f?.fields ?? {}).map(([k, v]) => v && <div key={k}>{t(k)}: <ReadText value={v} /></div>)}
                {f?.people?.map((x, i) => <div key={i}><Participant person={x} /></div>)}
                {f?.source && <div className="text-xs text-ink-soft"><BookOpen size={12} className="inline me-1" aria-hidden />{t('Source')}: <ReadText value={f.source} /></div>}
              </div>
            </li>
          )
        })}
      </ol>
      {pages}
      {marks.length > 0 && <Button leading={Route} variant="link" size="sm" className="mt-2 gap-1.5" onClick={() => setMap(!map)}>{t(map ? 'Hide the map' : 'Places of this life on a map')}</Button>}
      {map && marks.length > 0 && <PlaceMap marks={marks} path onPerson={(id) => focus(id, { center: true })} className="mt-2 h-64" />}
      {!marks.length && unplaced.length > 0 && <Button leading={MapPin} variant="link" size="sm" className="gap-1.5" onClick={() => setMap(!map)}>{t('not on the map')} · {unplaced.length}</Button>}
      {map && unplaced.length > 0 && (
        <p className="mt-1.5 text-xs text-ink-soft break-anywhere">
          {t('not on the map')}: {unplaced.map((u) => `${t(u.what)}${u.date ? ` ${d.date(u.date)}` : ''}, ${u.text} — ${t(u.why === 'unknown' ? 'not among the places' : u.why === 'no-date' ? 'no year' : u.why === 'ambiguous' ? 'several places have this name' : 'place has no coordinates')}`).join(' · ')}
        </p>
      )}
    </section>
  )
}
