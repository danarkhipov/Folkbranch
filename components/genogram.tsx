'use client'
// Genogram markers in the app: the kinds the archive uses, a marker's badge, the row of chips on a card with its
// editor, and the picker that adds them. Words: catalogue kinds are phrases of the interface, the archive's own kinds
// are shown as their editor typed them. Writes go through the card's own save, so they merge and land in history.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CircleHelp, EyeOff, ListX, Lock, Pencil, Plus, Search, Settings2, Spline, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select } from '@/components/ui/select'
import { inputClass } from '@/components/ui/input'
import { api, useApp } from '@/lib/client'
import { catalogueCategory, colorOf, hiddenByDefault, MARKER_CATEGORIES, markerKinds, markerYears, OWN_CATEGORY, OWN_COLOR, type MarkerColor, type MarkerKind, type MarkerKindRow } from '@/lib/genogram'
import { listWriter } from '@/lib/list-writes'
import { cn } from '@/lib/utils'
import { MARKER_TIE_HINT } from '@/lib/tie-edit'
import { yearOf, type Marker, type Person } from '@/lib/types'
import { MarkerBadge } from './marker-badge'
import { MarkerKindFields } from './marker-kind-fields'
import { isImageIcon } from '@/lib/marker-image'
import { openTieEditor, TieList } from './genogram-ties'
import { MarkerDetailFields, MarkerDetailList, rangeBlocks } from './marker-detail-fields'
import { DialogControl } from '@/components/ui/icon-button'
import { CardRow, CardRowMain, RowBadge, RowMeta } from '@/components/ui/card-row'
import { focusMarker, useRowChartFocus } from '@/lib/chart-focus'
import { EmptyAdd, GenoHeading, yearsWithDoubt } from './genogram-parts'

/** The kinds this archive uses, as this person may know them, and whether the owner offers identity markers. */
export function useMarkerKinds() {
  const { data: rows } = useQuery({ queryKey: ['marker-kinds'], queryFn: () => api<MarkerKindRow[]>('marker-kinds') })
  const { data: setting } = useQuery({ queryKey: ['genogram'], queryFn: () => api<{ identity: boolean }>('genogram') })
  return useMemo(() => {
    const kinds = markerKinds(rows ?? [])
    return { kinds, byId: new Map(kinds.map((k) => [k.id, k])), identity: !!setting?.identity, rows: rows ?? [], ready: !!rows }
  }, [rows, setting])
}

/** A kind's name, description and category in words: the catalogue's translated, the archive's own as typed. */
export const markerWords = (t: (phrase: string) => string) => ({
  label: (k: MarkerKind) => (k.builtin ? t(k.label) : k.label),
  description: (k: MarkerKind) => (k.builtin ? t(k.description) : k.description),
  category: (id: string) => { const c = catalogueCategory(id); return c ? t(c.label) : id === OWN_CATEGORY ? t('Own markers') : id },
})
export function useMarkerWords() {
  const { t } = useApp()
  return useMemo(() => markerWords(t), [t])
}

const newId = () => Math.random().toString(36).slice(2, 10)

/** Who a marker is shown to, in a word for the card: what editors chose, or what the kind says. */
function readersSee(m: Marker, kind: MarkerKind | undefined, living: boolean) {
  if (m.visibility === 'readers') return true
  if (m.visibility === 'editors') return false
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
      const last = groups[groups.length - 1]
      if (last?.category === category) last.items.push(m)
      else groups.push({ category, color: colorOf(kind?.color ?? OWN_COLOR).fg, items: [m] })
    }
    return { sorted, groups, byId }
  }, [list, byId])
}

/**
 * Under the name, on the card's other tabs: the badges of a few markers and how many relationships, without words; what
 * they are is in its tooltip and spoken name. A tap opens the Genogram tab, which it would only repeat, so it is not
 * shown there. Nothing when the card has none.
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
    <button type="button" className="geno-strip inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-left text-xs tabular-nums text-ink-soft hover:bg-muted hover:text-ink" onClick={onOpen} aria-label={said} title={said}>
      {shown.length > 0 && <span className="flex flex-none items-center" aria-hidden>
        {shown.map((k, i) => <span key={k.id} className={cn('rounded-full ring-2 ring-paper', i > 0 && '-ml-1.5')}><MarkerBadge kind={k} size={22} /></span>)}
      </span>}
      {kinds.length > shown.length && <span aria-hidden>+{kinds.length - shown.length}</span>}
      {ties > 0 && <span className="inline-flex flex-none items-center gap-0.5" aria-hidden><Spline size={14} strokeWidth={2} />{ties}</span>}
    </button>
  )
}

/**
 * The Genogram tab: one list to scan. Markers by category, then relationships, each section under a heading that stays
 * in sight while the list scrolls, with its + beside it. A section with nothing in it is one button that says what goes
 * there. A tap on a row opens all of it; on a laptop a row's remove button appears when the row is pointed at or
 * focused, under a finger it is always there. Every change is one entry in the history, so one undo brings it back.
 */
export function GenogramTab({ person, save }: { person: Person; save: (patch: Partial<Person>) => Promise<unknown> }) {
  const { t, canEdit, confirm } = useApp()
  const words = useMarkerWords()
  const [picking, setPicking] = useState(false)
  const list = useMemo(() => person.markers ?? [], [person.markers])
  // As the card's facts: each change builds on the list as last written, and the server merges what others did.
  const [writer] = useState(() => listWriter({ markers: list }, save))
  useEffect(() => writer.sync({ markers: list }), [writer, list])
  const edit = (change: (l: Marker[]) => Marker[]) => writer.edit('markers', change)
  const { groups, byId } = useMarkerGroups(list)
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
    <div className="geno-tab flex flex-col gap-5 px-4 pb-6">
      {(canEdit || list.length > 0) && (
        <section aria-labelledby={`markers-${person.id}`}>
          <GenoHeading id={`markers-${person.id}`} title={t('Markers')}>
            {canEdit && list.length > 0 && <DialogControl icon={Plus} label={t('Add markers')} aria-haspopup="dialog" aria-expanded={picking} onClick={add} />}
          </GenoHeading>
          {!list.length && <EmptyAdd label={t('Add markers')} hint={t('Roles, events, health, losses')} open={picking} onClick={add} />}
          <div className="flex flex-col gap-2">
            {groups.map((g) => (
              <section key={g.category} aria-label={words.category(g.category)} className="geno-group">
                <h4 className="geno-item flex min-h-8 items-center gap-2 pl-2 text-[11px] font-medium uppercase tracking-wide text-ink-soft">
                  <span className="size-2 flex-none rounded-full" style={{ background: g.color }} aria-hidden />
                  <span className="min-w-0 flex-1 break-anywhere">{words.category(g.category)}</span>
                  {canEdit && g.items.length > 1 && <DialogControl icon={ListX} label={`${t('Remove all')}: ${words.category(g.category)}`} className="geno-act hover:!text-destructive" onClick={() => void removeGroup(g)} />}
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
      <TieList person={person} />
      {picking && <MarkerPicker have={list} living={person.living} personId={person.id} onClose={closePicker} onAdd={(kinds) => edit((l) => [...l, ...kinds.map((kind) => ({ id: newId(), kind }))])} />}
    </div>
  )
}

/** One marker: badge, name, then years and the note on one line; a tap opens all of it, and an editor removes it inside the same card. */
function MarkerRow({ marker, kind, person, onChange, onRemove }: { marker: Marker; kind: MarkerKind | undefined; person: Person; onChange: (m: Marker) => void; onRemove: () => void }) {
  const { t, canEdit, dates } = useApp()
  const words = useMarkerWords()
  const [open, setOpen] = useState(false)
  const years = yearsWithDoubt(markerYears(marker, dates), marker.certainty)
  const label = kind ? words.label(kind) : t('Unknown marker')
  const hidden = canEdit && !readersSee(marker, kind, person.living)
  const said = [label, years, marker.note, hidden ? t('Seen only by editors') : ''].filter(Boolean).join(', ')
  // Pointing at the row (or focusing it, or pressing it with a finger) lights this marker on the person's card on the chart.
  const point = useRowChartFocus(() => focusMarker(person.id, marker.kind))
  return (
    <CardRow data-marker-kind={marker.kind} selected={open} actions={canEdit && <DialogControl icon={Trash2} label={`${t('Remove')}: ${label}`} className="hover:!text-destructive" onClick={onRemove} />} {...point}>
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
        <DialogControl label={t('Close')} onClick={finish} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 pb-3">
        {kind && words.description(kind) && <p className="text-xs leading-snug text-ink-soft">{words.description(kind)}</p>}
        {canEdit
          ? <MarkerDetailFields start={yearOf(person.birthDate || String(person.birthYear ?? '')) ?? undefined} value={m} set={set} commit={commit} hintId={hintId} byDefault={byDefault} hiddenNote={t('Readers and people with a view link do not see this marker.')} />
          : <MarkerDetailList value={m} />}
      </div>
      <div className="flex flex-none items-center gap-2 border-t border-border px-3 py-2">
        {canEdit && <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1.5 text-xs text-destructive hover:bg-muted" onClick={onRemove}><Trash2 size={13} aria-hidden /> {t('Remove the marker')}</button>}
        <button type="button" className="bar-btn ml-auto border border-border font-medium" disabled={canEdit && rangeBad} aria-describedby={canEdit && rangeBad ? hintId : undefined} onClick={finish}>{t('Done')}</button>
      </div>
    </>
  )
}

/**
 * Adds markers to a card: search, the categories, several at once. Hidden kinds are not offered, nor identity kinds
 * until the owner turns them on. A kind of the archive's own is made right here; the rest is in Settings → Genogram.
 */
export function MarkerPicker({ have, living, personId, onAdd, onClose }: { have: Marker[]; living: boolean; personId?: string; onAdd: (kinds: string[]) => void; onClose: () => void }) {
  const { t, canEdit, commands } = useApp()
  const { kinds, identity } = useMarkerKinds()
  const words = useMarkerWords()
  const qc = useQueryClient()
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [own, setOwn] = useState<{ id: string | null; label: string; description: string; hidden: boolean; category: string; sensitive: boolean; color: MarkerColor; icon: string; image: string | null } | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const on = new Set(have.map((m) => m.kind))
  const q = query.trim().toLocaleLowerCase()
  const offered = kinds.filter((k) => !k.hidden && (!k.optIn || identity) && (!q || [words.label(k), words.description(k), words.category(k.category)].some((s) => s.toLocaleLowerCase().includes(q))))
  const categories = [...MARKER_CATEGORIES.map((c) => c.id), ...new Set(kinds.filter((k) => !catalogueCategory(k.category)).map((k) => k.category))]
  const groups = categories.map((c) => [c, offered.filter((k) => k.category === c)] as const).filter(([, list]) => list.length)
  const toggle = (id: string) => setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))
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
      await qc.invalidateQueries({ queryKey: ['marker-kinds'] })
      if (!own.id) setChosen((list) => [...list, id])
      setOwn(null)
    } catch (e) { setFailed(`${t('Could not save')}: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  const blank = { id: null, label: query.trim().slice(0, 40), description: '', hidden: false, category: OWN_CATEGORY, sensitive: true, color: OWN_COLOR, icon: 'tag', image: null }
  const pickCategory = (category: string) => { const c = catalogueCategory(category); setOwn((o) => o && { ...o, category, ...(c ? { color: c.color } : {}) }) }
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="flex max-h-[calc(100dvh-32px)] max-w-lg flex-col gap-3 p-4 sm:max-w-lg">
        <div className="pr-10">
          <DialogTitle className="font-serif text-lg font-medium">{t('Markers')}</DialogTitle>
          <DialogDescription className="text-sm text-ink-soft">{t('Choose one or more. Markers with a lock are seen only by editors.')}</DialogDescription>
        </div>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input className={cn(inputClass, 'pl-8')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Find a marker')} aria-label={t('Find a marker')} autoFocus />
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1" role="group" aria-label={t('Markers')}>
          {!groups.length && <p className="py-6 text-center text-sm text-ink-soft">{t('No marker fits. You can make your own below.')}</p>}
          {groups.map(([category, list]) => (
            <section key={category} className="mb-3">
              <h3 className="sticky top-0 z-[1] bg-background py-1 text-xs font-medium uppercase tracking-wide text-ink-soft">{words.category(category)}</h3>
              <ul className="flex flex-col">
                {list.map((k) => {
                  const already = on.has(k.id)
                  const picked = chosen.includes(k.id)
                  const locked = hiddenByDefault(k, living)
                  const tie = personId && canEdit ? MARKER_TIE_HINT[k.id] : undefined
                  return (
                    <li key={k.id}>
                      <CardRow as="div" density="md" selected={picked} disabled={already}>
                        <CardRowMain
                          role="checkbox"
                          aria-checked={already || picked}
                          disabled={already}
                          onClick={() => toggle(k.id)}
                          align="start"
                          lead={<MarkerBadge kind={k} size={28} className="mt-0.5" />}
                          title={<>{words.label(k)}{locked && <Lock size={12} className="ml-1 inline flex-none align-baseline text-ink-soft" aria-label={t('Seen only by editors')} />}</>}
                          meta={(words.description(k) || already) ? <>
                            {words.description(k) && <span className="block text-xs leading-snug text-ink-soft">{words.description(k)}</span>}
                            {already && <span className="geno-already mt-0.5 flex items-center gap-1 text-xs text-ink-soft"><Check size={12} strokeWidth={2.5} className="flex-none" aria-hidden />{t('Already on the card')}</span>}
                          </> : undefined}
                          trail={/* Already on the card: the name stays readable; only the box shows it cannot be ticked again. */
                            <span className={cn('mt-1 grid size-5 flex-none place-items-center rounded border', already ? 'border-input bg-muted text-ink-soft' : picked ? 'border-ink bg-ink text-white' : 'border-input bg-white')} aria-hidden>{(already || picked) && <Check size={13} strokeWidth={3} />}</span>}
                        />
                      </CardRow>
                      {canEdit && !k.builtin && !own && <button type="button" className="mb-1 ml-[46px] inline-flex min-h-8 items-center gap-1 text-left text-xs text-ink-soft underline underline-offset-2 hover:text-ink" onClick={() => setOwn({ id: k.id, label: k.label, description: k.description, hidden: k.hidden, category: k.category, sensitive: k.sensitive, color: k.color, icon: k.iconName, image: isImageIcon(k.icon) ? k.icon : null })}><Pencil size={12} aria-hidden /> {t('Edit this marker')}</button>}
                      {/* A role that is really about one other person may be better as a line to them. */}
                      {tie && personId && <button type="button" className="mb-1 ml-[46px] text-left text-xs text-ink-soft underline underline-offset-2 hover:text-ink" onClick={() => { onClose(); openTieEditor({ a: personId, kind: tie }) }}>{t('Towards someone in particular? Add a relationship.')}</button>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {canEdit && (own ? (
            <form className="mb-2 flex flex-col gap-2.5 rounded-lg border border-border p-2.5" data-own-marker onSubmit={(e) => { e.preventDefault(); void createOwn() }}>
              <h3 className="text-sm font-medium">{own.id ? t('Edit this marker') : t('Your own marker')}</h3>
              <input className={inputClass} value={own.label} maxLength={40} onChange={(e) => setOwn({ ...own, label: e.target.value })} placeholder={t('Name, up to 40 characters')} aria-label={t('Name of the marker')} autoFocus />
              <Select look="small" aria-label={t('Category')} value={own.category} onChange={pickCategory} options={[...MARKER_CATEGORIES.map((c) => ({ value: c.id, label: t(c.label) })), { value: OWN_CATEGORY, label: t('Own markers') }, ...(catalogueCategory(own.category) || own.category === OWN_CATEGORY ? [] : [{ value: own.category, label: own.category }])]} />
              <MarkerKindFields value={own} onChange={(patch) => setOwn((o) => o && { ...o, ...patch })} preview={{ label: own.label }} />
              <label className="flex items-start gap-2 text-xs text-ink-soft"><input type="checkbox" className="mt-0.5 size-4 flex-none" checked={own.sensitive} onChange={(e) => setOwn({ ...own, sensitive: e.target.checked })} />{t('Seen only by editors (recommended until you are sure it is safe for everyone)')}</label>
              {failed && <p role="alert" className="text-xs text-destructive">{failed}</p>}
              <div className="flex gap-2">
                <button type="submit" className="bar-btn border border-border" disabled={busy || !own.label.trim()}>{own.id ? t('Save') : t('Create and choose')}</button>
                <button type="button" className="bar-btn" onClick={() => { setOwn(null); setFailed('') }}>{t('Cancel')}</button>
              </div>
            </form>
          ) : (
            <button type="button" className="mb-2 flex min-h-9 w-full items-center gap-2 rounded-lg px-1.5 text-left text-sm text-ink-soft hover:bg-muted hover:text-ink" onClick={() => setOwn(blank)}><Plus size={15} /> {t('Did not find it? Make your own marker')}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1.5 text-sm text-ink-soft underline underline-offset-2 hover:text-ink" onClick={() => { onClose(); commands.settings('genogram') }}><Settings2 size={14} /> {t('Manage markers')}</button>
          <div className="ml-auto flex gap-2">
            <button type="button" className="bar-btn" onClick={onClose}><X size={14} /> {t('Cancel')}</button>
            <button type="button" className="bar-btn on font-medium" disabled={!chosen.length} onClick={done}>{chosen.length ? t('Add {n}').replace('{n}', String(chosen.length)) : t('Add')}</button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
