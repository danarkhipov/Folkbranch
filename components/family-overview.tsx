'use client'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, CalendarPlus, Map as MapIcon, Plus } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useApp, useDates } from '@/lib/client'
import { ArchivesTab, PlacesTab, useRepositories } from './places-tab'
import { Segmented } from './person-fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { familyCalendar, familyNumbers, type ComingDay, type DayKind } from '@/lib/family-dates'
import { generationCounts, inMonth, monthCounts, topPlaces, topSurnames, upcomingYear, yearBins, type Ranked } from '@/lib/overview-stats'
import { LANGUAGES } from '@/lib/languages'
import { personName } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ScopeNote } from './scope-note'

const WORD: Record<DayKind, string> = {
  birthday: 'Birthday', 'birth-memory': 'Years since birth', 'death-memory': 'Years since death', wedding: 'Wedding anniversary', 'wedding-memory': 'Years since the wedding',
}
const PAGE = 20
const FEW = 5

/** The windows of the old tabs: a link that named one still lands on what it showed. */
export type OverviewSection = 'dates' | 'places' | 'archives'

/** One block of the overview: what it is in a word, what it is for in a line, then the content. */
function Card({ title, purpose, action, children, id, className }: { title: string; purpose: string; action?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <section id={id} className={cn('flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-white p-4', className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-serif text-base font-medium">{title}</h3>
          <p className="text-xs leading-snug text-ink-soft">{purpose}</p>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

/** Names with a bar behind each count: the biggest is full width, the rest in proportion. */
function RankList({ items, label }: { items: Ranked[]; label: string }) {
  const top = Math.max(1, ...items.map((i) => i.count))
  return (
    <ul className="flex flex-col gap-1.5" aria-label={label}>
      {items.map((i) => (
        <li key={i.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5">
          <span className="min-w-0 truncate" title={i.name}>{i.name}</span>
          <span className="text-xs tabular-nums text-ink-soft">{i.count}</span>
          <span className="col-span-2 block h-1.5 rounded-full bg-muted" aria-hidden><span className="block h-full rounded-full bg-primary/60" style={{ width: `${Math.max(4, (i.count / top) * 100)}%` }} /></span>
        </li>
      ))}
    </ul>
  )
}

/** What is coming up in the family, how it is spread over the years, and where it comes from. Everything is read from the cards. */
export function FamilyOverview({ onClose, onMap, section = 'dates' }: { onClose: () => void; onMap?: () => void; section?: OverviewSection }) {
  const { t, byId, focus, viewInfo } = useApp()
  const fmt = useDates()
  const [view, setView] = useState<OverviewSection>(section)
  const top = useRef<HTMLDivElement>(null)
  const go = (v: OverviewSection) => { setView(v); requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' })) }
  const open = (id: string) => { onClose(); focus(id, { center: true }) }
  const name = (id: string) => { const p = byId.get(id); return p ? personName(p) || t('Untitled') : '' }
  const person = (id: string) => <Button type="button" variant="link" className="min-w-0 text-left" onClick={() => open(id)}>{name(id)}</Button>

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="flex max-h-[calc(100dvh-32px)] max-w-3xl flex-col gap-4 overflow-y-auto text-sm sm:max-w-3xl" data-overview={view}>
        <div ref={top}>
          <DialogTitle className="font-serif text-lg font-medium">{t('Family overview')}</DialogTitle>
          <DialogDescription className="text-ink-soft">{t('What is coming up in the family, how the years are spread, and where its people and sources come from.')}</DialogDescription>
        </div>
        <ScopeNote onAll={() => { viewInfo?.reset() }} />
        {view === 'dates' ? (
          <Overview onOpen={open} person={person} fmt={fmt} onManage={go} onMap={onMap ? () => { onClose(); onMap() } : undefined} />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => go('dates')}><ArrowLeft /> {t('Back to overview')}</Button>
              <h3 className="font-serif text-base font-medium">{view === 'places' ? t('Places') : t('Archives')}</h3>
            </div>
            {view === 'places' ? <PlacesTab onOpen={open} /> : <ArchivesTab />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

type Fmt = ReturnType<typeof useDates>

function Overview({ onOpen, person, fmt, onManage, onMap }: { onOpen: (id: string) => void; person: (id: string) => ReactNode; fmt: Fmt; onManage: (v: OverviewSection) => void; onMap?: () => void }) {
  const { t, view: graph, canEdit } = useApp()
  const numbers = useMemo(() => familyNumbers(graph), [graph])
  const generations = useMemo(() => generationCounts(graph), [graph])
  const places = useMemo(() => topPlaces(graph), [graph])
  const surnames = useMemo(() => topSurnames(graph), [graph])
  const { data: archives = [] } = useRepositories()
  const used = useMemo(() => {
    const n = new Map<string, number>()
    for (const p of graph.persons) for (const s of p.sources) if (s.repositoryId) n.set(s.repositoryId, (n.get(s.repositoryId) ?? 0) + 1)
    return n
  }, [graph])
  const ranked = useMemo(() => archives.map((r) => ({ name: r.name, count: used.get(r.id) ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)), [archives, used])
  const living = numbers.living
  const empty = numbers.people === 0
  return (
    <div className="grid items-start gap-3 md:grid-cols-2">
      <ComingUp fmt={fmt} onOpen={onOpen} />
      <Card title={t('The family at a glance')} purpose={t('How many people, how the years are spread, how many generations.')} id="overview-glance">
        {empty ? <p className="text-ink-soft">{t('Nobody is in the archive yet. Add a person and their dates, and the numbers appear here.')}</p> : <>
          <div className="grid grid-cols-3 gap-2">
            <Tile label={t('People_count')} value={numbers.people} />
            <Tile label={t('Living')} value={living}>
              <span className="block h-1.5 rounded-full bg-muted" role="img" aria-label={`${t('Living')}: ${living} / ${numbers.people}`}><span className="block h-full rounded-full bg-primary/60" style={{ width: `${numbers.people ? (living / numbers.people) * 100 : 0}%` }} /></span>
            </Tile>
            <Tile label={t('Generations')} value={numbers.generations}>
              <span className="flex h-4 items-end gap-0.5" role="img" aria-label={`${t('Generations')}: ${generations.join(', ')}`}>
                {generations.map((c, i) => <span key={i} className="flex-1 rounded-sm bg-primary/60" style={{ height: `${Math.max(12, (c / Math.max(...generations)) * 100)}%` }} />)}
              </span>
            </Tile>
          </div>
          <Years onOpen={onOpen} />
          <dl className="flex flex-col">
            {numbers.earliest && <Fact label={t('Earliest year of birth')}>{numbers.earliest.year}, {person(numbers.earliest.id)}</Fact>}
            {numbers.oldest && <Fact label={t('Longest life')}>{numbers.oldest.age}, {person(numbers.oldest.id)}</Fact>}
          </dl>
          {surnames.length > 0 && <div className="flex flex-col gap-1.5"><h4 className="text-xs font-medium text-ink-soft">{t('Surnames')}</h4><RankList items={surnames} label={t('Surnames')} /></div>}
        </>}
      </Card>
      <Card title={t('Places')} purpose={t('Where the cards say people were born, lived or died.')} id="overview-places"
        action={<div className="flex flex-wrap gap-2">
          {onMap && <Button size="sm" variant="secondary" onClick={onMap}><MapIcon /> {t('Open on the map')}</Button>}
          <Button size="sm" variant="secondary" onClick={() => onManage('places')}>{canEdit ? t('Manage places') : t('All places')}</Button>
        </div>}>
        {places.length ? <RankList items={places} label={t('Places')} /> : <p className="text-ink-soft">{t('No places yet.')} {t('Places appear when a card has a place of birth or death.')}</p>}
      </Card>
      <Card title={t('Sources and archives')} purpose={t('Where the sources are kept: archives, libraries, parishes.')} id="overview-archives"
        action={<Button size="sm" variant="secondary" onClick={() => onManage('archives')}>{!canEdit ? t('All archives') : ranked.length ? t('Manage archives') : <><Plus /> {t('Add an archive')}</>}</Button>}>
        {ranked.length ? <RankList items={ranked.slice(0, 5).map((r) => ({ name: r.name, count: r.count }))} label={t('Archives')} /> : <p className="text-ink-soft">{t('No archives yet.')} {t('Add the archive where a source is kept, then choose it on a source of a person\'s card.')}</p>}
        {ranked.length > 5 && <p className="text-xs text-ink-faint">+{ranked.length - 5}</p>}
      </Card>
    </div>
  )
}

function Tile({ label, value, children }: { label: string; value: number; children?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-lg bg-muted px-2.5 py-2">
      <span className="text-xs leading-tight text-ink-soft">{label}</span>
      <span className="font-serif text-2xl leading-none tabular-nums">{value}</span>
      <span className="block h-4">{children}</span>
    </div>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-0"><dt className="text-ink-soft">{label}</dt><dd className="min-w-0 text-right">{children}</dd></div>

/** Births or deaths by decade: one shape for 82 people or 1,000. A bar opens who is in it. */
function Years({ onOpen }: { onOpen: (id: string) => void }) {
  const { t, view: graph, byId } = useApp()
  const [kind, setKind] = useState<'birth' | 'death'>('birth')
  const [pick, setPick] = useState<number | null>(null)
  const [more, setMore] = useState(PAGE)
  const data = useMemo(() => yearBins(graph, kind), [graph, kind])
  const peak = Math.max(1, ...data.bins.map((b) => b.ids.length))
  const chosen = pick !== null ? data.bins[pick] : null
  const range = (b: { from: number; to: number }) => (b.to === b.from ? `${b.from}` : `${b.from}–${b.to}`)
  const pickBin = (i: number) => { setPick(pick === i ? null : i); setMore(PAGE) }
  const first = data.bins[0], last = data.bins[data.bins.length - 1]
  return (
    <div className="flex min-w-0 flex-col gap-2" data-years>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-medium text-ink-soft">{kind === 'birth' ? t('Born in each decade') : t('Died in each decade')}</h4>
        <Segmented label={t('What to count')} value={kind} onChange={(v) => { setKind(v); setPick(null) }} options={[['birth', t('Births')], ['death', t('Deaths')]]} />
      </div>
      {!data.bins.length ? <p className="text-ink-soft">{t('No years yet. Years of birth and death written on the cards make this chart.')}</p> : <>
        <div role="group" aria-label={`${kind === 'birth' ? t('Births') : t('Deaths')}: ${range({ from: first.from, to: last.to })}`} className="flex h-24 items-end gap-px border-b border-border" data-bars>
          {data.bins.map((b, i) => {
            const n = b.ids.length
            return n ? (
              <button key={b.from} type="button" data-bin={b.from} aria-pressed={pick === i} aria-label={`${range(b)}: ${n}`} title={`${range(b)}: ${n}`}
                className="group flex h-full !min-w-0 flex-1 items-end rounded-t-sm p-0 focus-visible:outline-2 focus-visible:outline-offset-1" onClick={() => pickBin(i)}>
                <span className={cn('block w-full rounded-t-sm transition-colors', pick === i ? 'bg-accent' : 'bg-primary/55 group-hover:bg-primary')} style={{ height: `${Math.max(6, (n / peak) * 100)}%` }} />
              </button>
            ) : <span key={b.from} className="h-0.5 min-w-0 flex-1 bg-border" aria-hidden />
          })}
        </div>
        <div className="flex justify-between text-xs tabular-nums text-ink-faint" aria-hidden><span>{first.from}</span><span>{data.step === 10 ? '' : `${data.step}`}</span><span>{last.to}</span></div>
        {chosen && (
          <div className="flex flex-col gap-1 rounded-lg bg-muted px-3 py-2" data-chosen aria-live="polite">
            <p className="font-medium">{range(chosen)}: {chosen.ids.length}</p>
            <p className="flex flex-wrap gap-x-3 gap-y-0.5">{chosen.ids.slice(0, more).map((id) => <span key={id}><Button type="button" variant="link" onClick={() => onOpen(id)}>{byId.get(id) ? personName(byId.get(id)!) || t('Untitled') : ''}</Button></span>)}</p>
            {chosen.ids.length > more && <Button size="xs" variant="ghost" className="self-start" onClick={() => setMore(more + PAGE)}>{t('Show {n} more').replace('{n}', String(Math.min(PAGE, chosen.ids.length - more)))}</Button>}
          </div>
        )}
        {kind === 'birth' && data.undated > 0 && <p className="text-xs text-ink-faint">{t('Without a year of birth: {n}').replace('{n}', String(data.undated))}</p>}
        <details className="text-xs text-ink-soft">
          <summary className="w-fit cursor-pointer underline underline-offset-2">{t('As a table')}</summary>
          <table className="mt-1 w-full"><tbody>{data.bins.filter((b) => b.ids.length).map((b) => <tr key={b.from} className="border-b border-border last:border-0"><th scope="row" className="py-0.5 text-left font-normal">{range(b)}</th><td className="py-0.5 text-right tabular-nums">{b.ids.length}</td></tr>)}</tbody></table>
        </details>
      </>}
    </div>
  )
}

/** The next dates, soonest first; the month strip and "Show all" reach the whole year. */
function ComingUp({ fmt, onOpen }: { fmt: Fmt; onOpen: (id: string) => void }) {
  const { t, view: graph, byId } = useApp()
  const today = useMemo(() => new Date(), [])
  const days = useMemo(() => upcomingYear(graph, today), [graph, today])
  const months = useMemo(() => monthCounts(days, today), [days, today])
  // Every date with a day and a month comes round within a year, so the list says whether there is a file to save.
  const calendarDays = days.length
  const [all, setAll] = useState(false)
  const [month, setMonth] = useState<number | null>(null)
  const [q, setQ] = useState('')
  // How many are listed; a new month, search or "Show all" starts again from one page.
  const [paged, setPaged] = useState({ key: '', n: PAGE })
  const lang = fmt.style.lang
  const rel = useMemo(() => new Intl.RelativeTimeFormat(LANGUAGES[lang]?.locale ?? 'en', { numeric: 'auto' }), [lang])
  const monthName = useMemo(() => new Intl.DateTimeFormat(LANGUAGES[lang]?.locale ?? 'en', { month: 'long', timeZone: 'UTC' }), [lang])
  const monthLetter = useMemo(() => new Intl.DateTimeFormat(LANGUAGES[lang]?.locale ?? 'en', { month: 'narrow', timeZone: 'UTC' }), [lang])
  const when = (n: number) => (n >= 45 ? rel.format(Math.round(n / 30), 'month') : rel.format(n, 'day'))
  const name = (id: string) => { const p = byId.get(id); return p ? personName(p) || t('Untitled') : '' }
  const saveCalendar = () => {
    const url = URL.createObjectURL(new Blob([familyCalendar(graph, t)], { type: 'text/calendar' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'family-days.ics' })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const needle = q.trim().toLowerCase()
  const pool = useMemo(() => {
    let list = month !== null ? inMonth(days, months[month], today) : days
    if (needle) list = list.filter((d) => d.personIds.some((id) => name(id).toLowerCase().includes(needle)))
    return list
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, months, month, needle, today])
  const expanded = all || month !== null
  const key = `${month}|${needle}|${all}`
  const shown = paged.key === key ? paged.n : PAGE
  const setShown = (n: number) => setPaged({ key, n })
  const list = expanded ? pool.slice(0, shown) : pool.slice(0, FEW)
  const row = (d: ComingDay, i: number) => (
    <li key={`${d.kind}-${d.personIds.join()}-${i}`} className="flex items-baseline gap-3 border-b border-border py-1.5 last:border-0" data-day>
      <span className="w-14 flex-none tabular-nums text-ink-soft">{fmt.dayMonth(d.month, d.day)}</span>
      <span className="min-w-0 flex-1">
        {d.personIds.map((id, j) => <span key={id}>{j > 0 && ` ${t('and')} `}<Button type="button" variant="link" className="font-medium" onClick={() => onOpen(id)}>{name(id)}</Button></span>)}
        <span className="block text-xs text-ink-soft">{t(WORD[d.kind])}: {d.years}</span>
      </span>
      <span className="flex-none text-xs text-ink-faint">{when(d.daysAway)}</span>
    </li>
  )
  // The long list is cut by month, so a month's name stands over its dates.
  const groups = useMemo(() => {
    if (!expanded || month !== null) return null
    const out: { key: string; label: string; items: { d: ComingDay; i: number }[] }[] = []
    list.forEach((d, i) => {
      const at = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) + d.daysAway * 86_400_000)
      const key = `${at.getUTCFullYear()}-${at.getUTCMonth()}`
      const last = out[out.length - 1]
      if (last?.key === key) last.items.push({ d, i })
      else out.push({ key, label: `${monthName.format(at)}${at.getUTCFullYear() !== today.getFullYear() ? ` ${at.getUTCFullYear()}` : ''}`, items: [{ d, i }] })
    })
    return out
  }, [list, expanded, month, today, monthName])
  const peak = Math.max(1, ...months.map((m) => m.count))
  return (
    <Card title={t('Coming up')} purpose={t('Birthdays, anniversaries and days of remembrance in the next year, from the cards.')} id="overview-dates"
      action={<Button size="sm" variant="secondary" disabled={!calendarDays} title={t(calendarDays ? 'A file for the calendar on a phone or computer: birthdays, anniversaries and days of remembrance, every year.' : 'Only dates with a day and month go to the calendar, and there are none yet.')} onClick={saveCalendar}><CalendarPlus /> {t('To calendar')}</Button>}>
      {!days.length ? <p className="text-ink-soft">{t('Nothing in the next year. Dates appear here when written with a day and month, such as 12.03.1890.')}</p> : <>
        <div role="group" aria-label={t('Dates by month')} className="grid grid-cols-12 gap-0.5" data-months>
          {months.map((m, i) => {
            const label = `${monthName.format(new Date(Date.UTC(m.year, m.month - 1, 1)))}: ${m.count}`
            return (
              <button key={i} type="button" disabled={!m.count} aria-pressed={month === i} aria-label={label} title={label} data-month={i}
                className={cn('flex !min-w-0 flex-col items-center gap-0.5 rounded-md px-0 py-1 text-xs transition-colors disabled:cursor-default', month === i ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')} onClick={() => { setMonth(month === i ? null : i); setAll(false) }}>
                <span className="flex h-6 w-full items-end justify-center" aria-hidden><span className={cn('block w-3/5 rounded-t-sm', month === i ? 'bg-primary-foreground' : 'bg-primary/55')} style={{ height: m.count ? `${Math.max(12, (m.count / peak) * 100)}%` : 2, opacity: m.count ? 1 : 0.25 }} /></span>
                <span className={month === i ? '' : m.count ? 'text-ink-soft' : 'text-ink-faint'} aria-hidden>{monthLetter.format(new Date(Date.UTC(m.year, m.month - 1, 1)))}</span>
              </button>
            )
          })}
        </div>
        {expanded && <Input aria-label={t('Search')} placeholder={t('Search')} value={q} onChange={(e) => setQ(e.target.value)} />}
        {groups ? groups.map((g) => (
          <div key={g.key} className="flex flex-col"><h4 className="pt-1 text-xs font-medium capitalize text-ink-soft">{g.label}</h4><ul className="flex flex-col">{g.items.map(({ d, i }) => row(d, i))}</ul></div>
        )) : <ul className="flex flex-col">{list.map(row)}</ul>}
        {expanded && !pool.length && <p className="text-ink-soft">{t('Nothing found.')}</p>}
        <div className="flex flex-wrap gap-2">
          {expanded && pool.length > shown && <Button size="xs" variant="ghost" onClick={() => setShown(shown + PAGE)}>{t('Show {n} more').replace('{n}', String(Math.min(PAGE, pool.length - shown)))}</Button>}
          {!expanded && days.length > FEW && <Button size="xs" variant="ghost" onClick={() => setAll(true)}>{t('Show all')} ({days.length})</Button>}
          {expanded && <Button size="xs" variant="ghost" onClick={() => { setAll(false); setMonth(null); setQ('') }}>{t('Show fewer')}</Button>}
        </div>
      </>}
    </Card>
  )
}
