'use client'
// Genogram markers in the app: the kinds the archive uses, a marker's badge, the row of chips on a card with its
// editor, and the picker that adds them. Words: catalogue kinds are phrases of the interface, the archive's own kinds
// are shown as their editor typed them. Writes go through the card's own save, so they merge and land in history.
import { may } from '@/lib/access/policy'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CircleHelp, EyeOff, Lock, Pencil, Spline } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { api, useApp } from '@/lib/client'
import { statsSeen } from '@/lib/stats-seen'
import { catalogueCategory, colorOf, editorsOnlyCategory, hiddenByDefault, MARKER_CATEGORIES, markerYears, OWN_CATEGORY, OWN_COLOR, type MarkerColor, type MarkerKind, sensitiveCategory, sensitiveOwnKind } from '@/lib/genogram'
import { healthIndex } from '@/lib/health'
import { listWriter, type ListSend } from '@/lib/list-writes'
import { cn } from '@/lib/utils'
import { MARKER_TIE_HINT } from '@/lib/tie-edit'
import { yearOf, type Marker, type Person } from '@/lib/types'
import { MarkerBadge } from './marker-badge'
import { MarkerKindFields } from './marker-kind-fields'
import { isImageIcon } from '@/lib/marker-image'
import { openTieEditor } from './tie-controls'
import { TieList } from './genogram-ties'
import { MarkerDetailFields, MarkerDetailList, rangeBlocks } from './marker-detail-fields'
import { CloseButton, DialogControl } from '@/components/ui/icon-button'
import { CardRow, CardRowMain, RowBadge, RowMeta } from '@/components/ui/card-row'
import { focusMarker, useRowChartFocus } from '@/lib/chart-focus'
import { EmptyAdd, GenoHeading, yearsWithDoubt } from './genogram-parts'
import { Button } from '@/components/ui/button'
import { CheckRow, CheckMark } from '@/components/ui/checkbox'
import { PickerGroup, PickerList, PickerRow } from './ui/picker-list'
import { matchPeople } from '@/lib/person-search'
import { EmptyState } from '@/components/ui/empty-state'
import { ActionButton, ActionIcon } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { newId } from '@/lib/util/id'
import { useMarkerKinds, useMarkerWords } from './use-marker-kinds'
import { Notice } from '@/components/ui/notice'

/** Who a marker is shown to, in a word for the card: what editors chose, or what the kind says. */
function readersSee(m: Marker, kind: MarkerKind | undefined, living: boolean) {
  if (kind?.editorsOnly || m.visibility === 'editors') return false
  if (m.visibility === 'readers') return true
  return !hiddenByDefault(kind, living)
}

/** A card's markers by category, in the catalogue's order: as the chart's badge, the legend and the tab list them. */
function useMarkerGroups(list: Marker[]) {
  const { byId } = useMarkerKinds()
  return useMemo(() => {
    const order = (m: Marker) => byId.get(m.kind)?.position ?? Number.MAX_SAFE_INTEGER
    const sorted = [...list].sort((a, b) => order(a) - order(b))
    const groups: { category: string; color: string; items: Marker[] }[] = []
    for (const m of sorted) {
      const kind = byId.get(m.kind)
      const category = kind?.category ?? OWN_CATEGORY
      const group = groups.find((g) => g.category === category)
      if (group) group.items.push(m)
      else groups.push({ category, color: colorOf(kind?.color ?? OWN_COLOR).fg, items: [m] })
    }
    return { sorted, groups, byId }
  }, [list, byId])
}

/**
 * Under the name, on every tab: the badges of a few markers and how many relationships, without words; what
 * they are is in its tooltip and spoken name. A tap opens the Genogram tab. Nothing when the card has none.
 */
export function CardMarkerStrip({ person, onOpen }: { person: Person; onOpen: () => void }) {
  const { t, graph } = useApp()
  const words = useMarkerWords()
  const list = useMemo(() => person.markers ?? [], [person.markers])
  const { sorted, byId } = useMarkerGroups(list)
  const kinds = [...new Map(sorted.map((m) => [m.kind, byId.get(m.kind)])).values()].filter((k): k is MarkerKind => !!k)
  const ties = graph.ties?.filter((x) => x.aId === person.id || x.bId === person.id).length ?? 0
  if (!list.length && !ties) return null
  const shown = kinds.slice(0, 6)
  const said = [kinds.length ? `${t('Genogram')}: ${kinds.map((k) => words.label(k)).join(', ')}` : t('Genogram'), ties ? `${t('Relationships')}: ${ties}` : ''].filter(Boolean).join('. ')
  return (
    <Button variant="bare" type="button" className="geno-strip inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-left text-xs tabular-nums text-ink-soft hover:bg-muted hover:text-ink" onClick={onOpen} aria-label={said} title={said}>
      {shown.length > 0 && <span className="flex flex-none items-center" aria-hidden>
        {shown.map((k, i) => <span key={k.id} className={cn('rounded-full ring-2 ring-paper', i > 0 && '-ml-1.5')}><MarkerBadge kind={k} size={22} /></span>)}
      </span>}
      {kinds.length > shown.length && <span aria-hidden>+{kinds.length - shown.length}</span>}
      {ties > 0 && <span className="inline-flex flex-none items-center gap-0.5" aria-hidden><Spline size={14} strokeWidth={2} />{ties}</span>}
    </Button>
  )
}

/**
 * The Genogram tab: one list to scan. Markers by category, then relationships, each section under a heading that stays
 * in sight while the list scrolls, with its + beside it. A section with nothing in it is one button that says what goes
 * there. A tap on a row opens all of it; on a laptop a row's remove button appears when the row is pointed at or
 * focused, under a finger it is always there. Every change is one entry in the history, so one undo brings it back.
 */
export function GenogramTab({ person, save }: { person: Person; save: ListSend<Partial<Person>> }) {
  const { t, canEdit, confirm } = useApp()
  const words = useMarkerWords()
  const [selected, setFilter] = useState('all')
  const [picking, setPicking] = useState(false)
  useEffect(() => statsSeen({ used: 'genogram' }), [])
  const list = useMemo(() => person.markers ?? [], [person.markers])
  // As the card's facts: each change builds on the list as last written, and the server merges what others did.
  const [writer] = useState(() => listWriter({ markers: list }, (patch, base, kept) => save(patch, base, kept)))
  useEffect(() => writer.sync({ markers: list }), [writer, list])
  const edit = (change: (l: Marker[]) => Marker[]) => writer.edit('markers', change)
  const { groups, byId } = useMarkerGroups(list)
  const filters = list.length > 6 && groups.some(g => g.category === 'health') && groups.some(g => g.category !== 'health')
  const filter = filters ? selected : 'all'
  const removeGroup = async (g: { category: string; items: Marker[] }) => {
    const label = words.category(g.category)
    if (!await confirm(`${t('Remove the markers of this category?')} ${label}: ${g.items.length}`, t('Remove'), t('One undo in History brings them back.'))) return
    const gone = new Set(g.items.map((m) => m.id))
    edit((l) => l.filter((m) => !gone.has(m.id)))
  }
  // The picker leaves when it closes, so focus goes back by hand to the button that opened it.
  const opener = useRef<HTMLElement | null>(null)
  const add = () => { opener.current = document.activeElement as HTMLElement | null; setPicking(true) }
  const closePicker = () => { setPicking(false); requestAnimationFrame(() => { if (opener.current?.isConnected) opener.current.focus() }) }
  return (
    <div className="geno-tab flex flex-col gap-3 px-4 pt-2 pb-4">
      {(canEdit || list.length > 0) && (
        <section aria-labelledby={`markers-${person.id}`}>
          <GenoHeading id={`markers-${person.id}`} title={t('Markers')}>
            {canEdit && list.length > 0 && <ActionButton action="add" variant="ghost" size="xs" aria-label={t('Add markers')} aria-haspopup="dialog" aria-expanded={picking} onClick={add}>{t('Add markers')}</ActionButton>}
          </GenoHeading>
          {!list.length && <EmptyAdd label={t('Add markers')} hint={t('Roles, events, health, losses')} open={picking} onClick={add} />}
          {filters && <Segmented fill dense className="my-2" label={t('Markers')} value={filter} onChange={setFilter} options={[
            { value: 'all', label: t('All markers') }, { value: 'health', label: t('Health') }, { value: 'history', label: t('Family history') },
          ]} />}
          <div className="flex flex-col gap-2">
            {groups.filter((g) => filter === 'all' || (filter === 'health') === (g.category === 'health')).map((g) => (
              <section key={g.category} aria-label={words.category(g.category)} className="geno-group">
                <h4 className="geno-item flex min-h-8 items-center gap-2 pl-2 text-[11px] font-medium uppercase tracking-wide text-ink-soft">
                  <span className="size-2 flex-none rounded-full" style={{ background: g.color }} aria-hidden />
                  <span className="min-w-0 flex-1 break-anywhere">{g.category === 'health' ? t('Health') : words.category(g.category)}</span>
                  {canEdit && g.items.length > 1 && <DialogControl action="delete" label={`${t('Remove all')}: ${words.category(g.category)}`} className="geno-act hover:!text-destructive" onClick={() => void removeGroup(g)} />}
                </h4>
                <ul className="flex flex-col">
                  {g.items.map((m) => (
                    <MarkerRow key={m.id} marker={m} kind={byId.get(m.kind)} person={person} onChange={(next) => edit((l) => l.map((x) => (x.id === m.id ? next : x)))} onRemove={() => edit((l) => l.filter((x) => x.id !== m.id))} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </section>
      )}
      {filter !== 'health' && <TieList person={person} />}
      {picking && <MarkerPicker have={list} living={person.living} personId={person.id} onClose={closePicker} onAdd={(kinds) => { setFilter('all'); edit((l) => [...l, ...kinds.map((kind) => ({ id: newId(), kind }))]) }} />}
    </div>
  )
}

/** One marker: badge, name, then years and the note on one line; a tap opens all of it, and an editor removes it inside the same card. */
function MarkerRow({ marker, kind, person, onChange, onRemove }: { marker: Marker; kind: MarkerKind | undefined; person: Person; onChange: (m: Marker) => void; onRemove: () => void }) {
  const { t, canEdit, dates } = useApp()
  const words = useMarkerWords()
  const [open, setOpen] = useState(false)
  const years = yearsWithDoubt(markerYears(marker.kind === 'child-death' && !marker.to ? { ...marker, to: marker.from } : marker, dates), marker.certainty)
  const label = kind ? words.label(kind) : t('Unknown marker')
  const hidden = canEdit && !readersSee(marker, kind, person.living)
  const said = [label, years, marker.note, hidden ? t('Seen only by editors') : ''].filter(Boolean).join(', ')
  // Pointing at the row (or focusing it, or pressing it with a finger) lights this marker on the person's card on the chart.
  const point = useRowChartFocus(() => focusMarker(person.id, marker.kind))
  return (
    <CardRow data-marker-kind={marker.kind} selected={open} actions={canEdit && <DialogControl action="delete" label={`${t('Remove')}: ${label}`} className="hover:!text-destructive" onClick={onRemove} />} {...point}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <CardRowMain
            className="geno-chip"
            aria-label={said}
            lead={kind ? <MarkerBadge kind={kind} size={28} /> : <RowBadge size={28}><CircleHelp size={16} /></RowBadge>}
            title={label}
            trail={hidden ? <EyeOff size={12} className="flex-none text-ink-faint" aria-hidden /> : undefined}
            meta={(years || marker.note) ? (
              <RowMeta>
                {years && <span className="flex-none tabular-nums">{years}</span>}
                {years && marker.note && <span aria-hidden className="flex-none text-ink-faint">·</span>}
                {marker.note && <span className="min-w-0 truncate">{marker.note}</span>}
              </RowMeta>
            ) : undefined}
          />
        </PopoverTrigger>
        {/* It opens to be read: the editor's fields wait for a tap, not with the first one selected under the keyboard. */}
        {/* The fields scroll inside; the header with its ✕ and the footer with Done stay in sight, on a phone too. */}
        <PopoverContent align="start" collisionPadding={8} tabIndex={-1} onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement | null)?.focus?.() }} className="geno-detail flex max-h-[var(--radix-popover-content-available-height)] w-[min(340px,calc(var(--app-w)-24px))] flex-col overflow-hidden p-0 text-sm outline-none">
          <MarkerDetails marker={marker} kind={kind} person={person} onChange={onChange} onClose={() => setOpen(false)} onRemove={() => { setOpen(false); onRemove() }} />
        </PopoverContent>
      </Popover>
    </CardRow>
  )
}

/**
 * What is known about one marker. An editor fills it in here; a field is saved when it loses focus, and Done or the ✕
 * saves what is still being typed before closing. Removing it is one entry in the history, so one undo brings it back.
 */
function MarkerDetails({ marker, kind, person, onChange, onClose, onRemove }: { marker: Marker; kind: MarkerKind | undefined; person: Person; onChange: (m: Marker) => void; onClose: () => void; onRemove: () => void }) {
  const { t, canEdit } = useApp()
  const words = useMarkerWords()
  const [m, setM] = useState(marker)
  // A newer marker from the server replaces what is shown, as the card's other fields do.
  const [was, setWas] = useState(marker)
  if (was !== marker) { setWas(marker); setM(marker) }
  // What was last saved: leaving a field and then pressing Done saves once, not twice.
  const saved = useRef(marker)
  useEffect(() => { saved.current = marker }, [marker])
  const hintId = useId()
  // A range that ends before it starts is never saved; the card keeps the dates it had (an old record already wrong may still change its other fields).
  const rangeBad = rangeBlocks(m, marker)
  const commit = (next = m) => { if (rangeBlocks(next, marker)) return; if (JSON.stringify(next) !== JSON.stringify(saved.current)) { saved.current = next; onChange(next) } }
  const set = (patch: Partial<Marker>, now = false) => { const next = Object.fromEntries(Object.entries({ ...m, ...patch }).filter(([, v]) => v !== '' && v !== undefined)) as unknown as Marker; setM(next); if (now) commit(next) }
  // Closed with a wrong range: the rest is saved, the dates go back to what they were.
  const finish = () => { if (canEdit) commit(rangeBad ? Object.fromEntries(Object.entries({ ...m, from: marker.from, to: marker.to }).filter(([, v]) => v !== '' && v !== undefined)) as unknown as Marker : m); onClose() }
  const byDefault = hiddenByDefault(kind, person.living)
  return (
    <>
      <div className="flex flex-none items-start gap-2.5 px-3 pb-2 pt-3">
        {kind && <MarkerBadge kind={kind} size={34} />}
        <div className="min-w-0 flex-1">
          <div className="break-anywhere font-serif text-base font-medium leading-snug">{kind ? words.label(kind) : t('Unknown marker')}</div>
          {kind && <div className="text-xs text-ink-soft">{words.category(kind.category)}</div>}
        </div>
        <CloseButton onClick={finish} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 pb-3">
        {kind && words.description(kind) && <p className="text-xs leading-snug text-ink-soft">{words.description(kind)}</p>}
        {canEdit
          ? <MarkerDetailFields start={yearOf(person.birthDate || String(person.birthYear ?? '')) ?? undefined} value={m} set={set} commit={commit} hintId={hintId} byDefault={byDefault} editorsOnly={kind?.editorsOnly} hiddenNote={t('Readers and people with a view link do not see this marker.')} />
          : <MarkerDetailList value={m} />}
      </div>
      <div className="flex flex-none items-center gap-2 border-t border-border px-3 py-2">
        {canEdit && <ActionButton action="delete" variant="ghost" className="px-1.5 text-xs text-destructive hover:bg-muted hover:text-destructive" onClick={onRemove}>{t('Remove the marker')}</ActionButton>}
        <Button type="button" variant="secondary" className="ml-auto font-medium" disabled={canEdit && rangeBad} aria-describedby={canEdit && rangeBad ? hintId : undefined} onClick={finish}>{t('Done')}</Button>
      </div>
    </>
  )
}

/**
 * Adds markers to a card: search, the categories, several at once. Hidden kinds are not offered, nor identity kinds
 * until the owner turns them on. A kind of the archive's own is made right here; the rest is in Settings → Genogram.
 */
export function MarkerPicker({ have, living, personId, onAdd, onClose }: { have: Marker[]; living: boolean; personId?: string; onAdd: (kinds: string[]) => void; onClose: () => void }) {
  const { t, me, canEdit, commands } = useApp()
  const { kinds, identity } = useMarkerKinds()
  const words = useMarkerWords()
  const qc = useQueryClient()
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [own, setOwn] = useState<{ id: string | null; label: string; description: string; hidden: boolean; category: string; sensitive: boolean; color: MarkerColor; icon: string; image: string | null } | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const on = new Set(have.map((m) => m.kind))
  const matches = (k: MarkerKind) => matchPeople([{ search: [words.label(k), k.label, words.description(k), words.category(k.category), healthIndex.get(k.id)?.search].join(' ') }], query).length > 0
  const offered = kinds.filter((k) => !k.hidden && (!k.optIn || identity) && matches(k))
  const categories = [...MARKER_CATEGORIES.map((c) => c.id), ...new Set(kinds.filter((k) => !catalogueCategory(k.category)).map((k) => k.category))]
  // The owner is told where a group that is switched off went: browsing, or searching for one of its markers.
  const offOptIn = new Set(may(me, 'visibility.edit') && !identity ? kinds.filter((k) => k.optIn && matches(k)).map((k) => k.category) : [])
  const sections = { body: t('Body'), mind: t('Brain and mental health'), addictions: t('Addictions') }
  const order = new Map([...healthIndex.keys()].map((id, index) => [id, index]))
  const health = offered.filter((k) => k.category === 'health' && (query.trim() || !k.builtin || healthIndex.get(k.id)?.primary))
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
  const groups = [
    ...Object.entries(sections).map(([key, label]) => ({
      category: 'health-' + key, label, healthGroup: true,
      list: health.filter((k) => (healthIndex.get(k.id)?.group ?? 'body') === key),
    })),
    ...categories.filter((c) => c !== 'health').map((category) => ({
      category, label: words.category(category), healthGroup: false, list: offered.filter((k) => k.category === category),
    })),
  ].filter(({ category, list }) => list.length || offOptIn.has(category))
  const scroller = useRef<HTMLDivElement>(null)
  // A new search starts at its first result, not where the longer list was left.
  useEffect(() => { scroller.current?.closest('[cmdk-list]')?.scrollTo(0, 0) }, [query])
  const jump = (category: string) => {
    const box = scroller.current?.closest('[cmdk-list]'), section = box?.querySelector<HTMLElement>(`[data-group="${CSS.escape(category)}"]`)
    if (box && section) box.scrollTop += section.getBoundingClientRect().top - box.getBoundingClientRect().top
  }
  const toggle = (id: string) => setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))
  // Only offer a relationship for a single role: switching editors would discard a multi-selection.
  const tie = canEdit && chosen.length === 1 ? MARKER_TIE_HINT[chosen[0]] : undefined
  const done = () => { if (chosen.length) onAdd(chosen); onClose() }
  const createOwn = async () => {
    if (!own?.label.trim()) return
    setBusy(true)
    setFailed('')
    try {
      // The icon, colour and picture are saved with the kind in one go; an existing kind keeps what the form does not show.
      const body = { label: own.label.trim(), description: own.description, category: own.category, color: own.color, icon: own.icon, image: own.image, sensitive: own.sensitive, hidden: own.hidden }
      const { id } = own.id
        ? await api<{ id: string }>(`marker-kinds/${encodeURIComponent(own.id)}`, { method: 'PUT', json: body }).then(() => ({ id: own.id as string }))
        : await api<{ id: string }>('marker-kinds', { json: body })
      await qc.invalidateQueries({ queryKey: qk.markerKinds })
      if (!own.id) setChosen((list) => [...list, id])
      setOwn(null)
    } catch (e) { setFailed(`${t('Could not save')}: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  const blank = { id: null, label: query.trim().slice(0, 40), description: '', hidden: false, category: OWN_CATEGORY, sensitive: true, color: OWN_COLOR, icon: 'tag', image: null }
  const pickCategory = (category: string) => { const c = catalogueCategory(category); setOwn((o) => o && { ...o, category, ...(c ? { color: c.color } : {}) }) }
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent size="3xl" className="flex flex-col gap-3 p-4">
        <div className="pr-10">
          <DialogTitle>{t('Markers')}</DialogTitle>
          <DialogDescription className="text-sm text-ink-soft">{t('Choose one or more. Markers with a lock are seen only by editors.')}</DialogDescription>
        </div>
        <PickerList query={query} onQuery={setQuery} placeholder={t('Find a marker')} className="max-h-none"
          toolbar={<Select className="w-40 max-sm:w-32" size="sm" aria-label={t('Go to a group')} placeholder={t('Go to a group')} value="" onChange={jump} options={groups.map(({ category, label }) => ({ value: category, label }))} />}>
          <div ref={scroller} onKeyDown={(e) => e.stopPropagation()}>
            {!groups.length && <EmptyState align="center" title={t('No marker fits. You can make your own below.')} />}
            {groups.map(({ category, list, label, healthGroup }, i) => (
              <div key={category}>
                {groups[i - 1]?.healthGroup !== healthGroup && <h3 className="flex items-center justify-between px-2 pt-2 font-serif text-base">
                  {healthGroup ? t('Health') : t('Family history')}
                  {healthGroup && !query.trim() && <span className="font-sans text-xs text-ink-soft">{t('49 more via search')}</span>}
                </h3>}
                <PickerGroup id={category} title={label}>
                  {offOptIn.has(category) && <Button type="button" variant="link" size="sm" className="mb-1 text-left" onClick={() => { onClose(); commands.settings('genogram') }}>{t('Sexuality and gender markers are off. Turn them on in Settings → Genogram.')}</Button>}
                  <ul className="grid gap-x-3 sm:grid-cols-2">
                    {list.map((k) => {
                      const already = on.has(k.id)
                      const picked = chosen.includes(k.id)
                      const locked = hiddenByDefault(k, living)
                      return (
                        <li key={k.id} className="relative min-w-0">
                          <PickerRow value={k.id} disabled={already} onSelect={() => toggle(k.id)} aria-checked={already || picked} className={cn("min-h-11 sm:min-h-8 sm:pointer-coarse:min-h-8 max-sm:text-[13px] max-sm:leading-4 data-[disabled=true]:opacity-100", !already && !chosen.length && "pr-11 sm:pr-8")}>
                            <MarkerBadge kind={k} size={24} />
                            <span className="flex min-w-0 flex-1 items-center" title={[words.label(k), words.description(k)].filter(Boolean).join(" — ")}>
                              <span className="break-anywhere sm:pointer-fine:truncate">{words.label(k)}</span>{locked && <Lock size={12} className="ml-1 inline text-ink-soft" aria-label={t('Seen only by editors')} />}
                              {already && <span className="geno-already sr-only">{t('Already on the card')}</span>}
                            </span>
                            {(already || chosen.length > 0) && <CheckMark checked={already || picked} muted={already} />}
                          </PickerRow>
                          {!already && !chosen.length && <Button variant="bare" className="absolute right-0 top-0 size-11 justify-center rounded-md text-ink-soft hover:bg-muted hover:text-ink sm:size-8" aria-label={t('Add') + ' ' + words.label(k)} onClick={() => { onAdd([k.id]); onClose() }}><ActionIcon action="add" size={16} /></Button>}
                          {canEdit && !k.builtin && !own && <Button type="button" variant="link" size="sm" className="mb-1 ml-[46px] items-center gap-1 text-left" onClick={() => setOwn({ id: k.id, label: k.label, description: k.description, hidden: k.hidden, category: k.category, sensitive: k.sensitive, color: k.color, icon: k.iconName, image: isImageIcon(k.icon) ? k.icon : null })}><Pencil size={12} aria-hidden /> {t('Edit this marker')}</Button>}
                        </li>
                      )
                    })}
                  </ul>
                </PickerGroup>
              </div>
            ))}
          </div>
          {canEdit && (own ? (
            <form className="mb-2 flex flex-col gap-2.5 rounded-lg border border-border p-2.5" data-own-marker onKeyDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void createOwn() }}>
              <h3 className="text-sm font-medium">{own.id ? t('Edit this marker') : t('Your own marker')}</h3>
              <Input value={own.label} maxLength={40} onChange={(e) => setOwn({ ...own, label: e.target.value })} placeholder={t('Name, up to 40 characters')} aria-label={t('Name of the marker')} autoFocus />
              <Select size="sm" aria-label={t('Category')} value={own.category} onChange={pickCategory} options={[...MARKER_CATEGORIES.map((c) => ({ value: c.id, label: t(c.label) })), { value: OWN_CATEGORY, label: t('Own markers') }, ...(catalogueCategory(own.category) || own.category === OWN_CATEGORY ? [] : [{ value: own.category, label: own.category }])]} />
              <MarkerKindFields value={own} onChange={(patch) => setOwn((o) => o && { ...o, ...patch })} preview={{ label: own.label }} />
              <CheckRow align="start" className="text-xs text-ink-soft" disabled={sensitiveCategory(own.category)} checked={sensitiveOwnKind(own)} onChange={(e) => setOwn({ ...own, sensitive: e.target.checked })} label={editorsOnlyCategory(own.category) ? t('This kind is never shown to readers or view links.') : sensitiveCategory(own.category) ? t('Markers in this category are hidden from readers unless an editor opens one on a card.') : t('Seen only by editors (recommended until you are sure it is safe for everyone)')} />
              {failed && <Notice>{failed}</Notice>}
              <div className="flex gap-2">
                <Button type="submit" variant="secondary" disabled={busy || !own.label.trim()}>{own.id ? t('Save') : t('Create and choose')}</Button>
                <Button type="button" variant="bar" onClick={() => { setOwn(null); setFailed('') }}>{t('Cancel')}</Button>
              </div>
            </form>
          ) : (
            <Button variant="ghost" className="mb-2 w-full justify-start px-1.5 font-normal text-ink-soft hover:text-ink" onClick={() => setOwn(blank)}><ActionIcon action="add" size={15} /> {t('Did not find it? Make your own marker')}</Button>
          ))}
        </PickerList>
        {tie && personId && !own && (
          <Button type="button" variant="link" size="sm" className="self-start whitespace-normal text-left" onClick={() => { onClose(); openTieEditor({ a: personId, kind: tie }) }}>
            {t('Towards someone in particular? Add a relationship.')}
          </Button>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <Button type="button" variant="link" className="items-center gap-1.5" onClick={() => { onClose(); commands.settings('genogram') }}><ActionIcon action="settings" size={14} /> {t('Manage markers')}</Button>
          {chosen.length > 0 && <Button type="button" variant="link" size="sm" onClick={() => setChosen([])}>{t('Deselect all')}</Button>}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="bar" onClick={onClose}>{t('Cancel')}</Button>
            <Button type="button" variant="primary" className="font-medium" disabled={!chosen.length} onClick={done}>{chosen.length ? t('Add {n}').replace('{n}', String(chosen.length)) : t('Add')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
