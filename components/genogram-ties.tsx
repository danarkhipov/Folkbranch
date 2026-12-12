'use client'
// Relationship lines in the app: the kinds this archive offers, a small sample of each line, the picker, the editor of one
// tie (who with, which kind, which way, the details) and the list on a card. Catalogue kinds are phrases of the interface.
// Writes go to /api/v1/ties and land in history, so every change has an undo. The editor is one for the whole app: the
// card, the chart's bars and a drag all open it through openTieEditor, and TieEditorHost shows it.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, EyeOff, Lock, Plus, Search, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { inputClass } from '@/components/ui/input'
import { api, avatarUrl, undoFailure, useApp } from '@/lib/client'
import { sync, tempId } from '@/lib/sync'
import { colorOf, OWN_CATEGORY } from '@/lib/genogram'
import { TIE_CATEGORIES, tieCategory, tieKinds, tieOther, tieYears, type TieKind } from '@/lib/genogram-ties'
import { fitWay, swatchOf, tieHiddenFromReaders, tiesOf, tieWays, wayAsStored, wayFrom, type TieWay } from '@/lib/tie-edit'
import { cn } from '@/lib/utils'
import { personName, yearOf, type Person, type Tie } from '@/lib/types'
import { MarkerDetailFields, MarkerDetailList, rangeBlocks, type DetailValue } from './marker-detail-fields'
import { PersonPopover } from './person-pickers'
import { DialogControl } from '@/components/ui/icon-button'
import { CardRow, CardRowMain, RowMeta } from '@/components/ui/card-row'
import { focusTie, useRowChartFocus } from '@/lib/chart-focus'
import { EmptyAdd, GenoHeading, yearsWithDoubt } from './genogram-parts'

const CATALOGUE = tieKinds([])

/** The tie kinds of this archive, the hidden ones marked; the catalogue until the server answers. */
export function useTieKinds() {
  const { data } = useQuery({ queryKey: ['tie-kinds'], queryFn: () => api<TieKind[]>('tie-kinds') })
  return useMemo(() => {
    const kinds = data ?? CATALOGUE
    return { kinds, byId: new Map(kinds.map((k) => [k.id, k])) }
  }, [data])
}

/** A kind's name, description and category in words: the catalogue's translated, the archive's own as typed. */
export const tieWords = (t: (phrase: string) => string) => ({
  label: (k: TieKind) => (k.builtin ? t(k.label) : k.label),
  description: (k: TieKind) => (k.builtin ? t(k.description) : k.description),
  category: (id: string) => { const c = tieCategory(id); return c ? t(c.label) : id === OWN_CATEGORY ? t('Own markers') : id },
})
export function useTieWords() {
  const { t } = useApp()
  return useMemo(() => tieWords(t), [t])
}

/** A short straight sample of the line a kind draws, in its category's colour; arrowheads follow `way`. */
export function TieSwatch({ kind, way = 'forward', width = 28, height = 10, className }: { kind: TieKind | undefined; way?: TieWay; width?: number; height?: number; className?: string }) {
  if (!kind) return <span aria-hidden className={cn('inline-block flex-none border-t border-dashed border-ink-faint', className)} style={{ width }} />
  const s = swatchOf(kind.line, way, width, height)
  return (
    <svg aria-hidden width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn('tie-swatch flex-none overflow-visible', className)} style={{ color: colorOf(kind.color).fg }}>
      {s.strokes.map((x, i) => <path key={i} d={x.d} fill="none" stroke="currentColor" strokeWidth={x.width} strokeDasharray={x.dash} strokeLinecap={x.dash ? 'round' : 'butt'} strokeLinejoin="round" />)}
      {s.outlines.map((d, i) => <path key={`o${i}`} d={d} fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />)}
      {s.fills.map((d, i) => <path key={`f${i}`} d={d} fill="currentColor" />)}
    </svg>
  )
}

/** What opens the editor: an existing tie seen from `a`, or a new one from `a`, with the other person and kind when known. */
export interface TieEditorOpen { tie?: Tie; a: string; b?: string; kind?: string }

let opened: (TieEditorOpen & { serial: number }) | null = null
let serial = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

/** Opens the relationship editor over whatever is on screen, or closes it with null. */
export function openTieEditor(next: TieEditorOpen | null) {
  opened = next && { ...next, serial: ++serial }
  for (const fn of listeners) fn()
}

/** Whether the editor is open for something `is` true of; a button that opens it shows itself pressed meanwhile. */
export function useTieEditorOpen(is: (o: TieEditorOpen) => boolean) {
  return useSyncExternalStore(subscribe, () => !!opened && is(opened), () => false)
}

/** The one place the relationship editor is shown: mounted once in the app. */
export function TieEditorHost() {
  const open = useSyncExternalStore(subscribe, () => opened, () => null)
  if (!open) return null
  const { serial: key, ...rest } = open
  return <TieEditor key={key} {...rest} onClose={() => openTieEditor(null)} />
}

/** The fields a tie's details are sent as. */
const DETAILS = ['from', 'to', 'note', 'source', 'certainty', 'visibility'] as const
const detailsOf = (tie?: Tie): DetailValue => Object.fromEntries(DETAILS.flatMap((f) => (tie?.[f] ? [[f, tie[f]]] : [])))
/** What is filled in; with `keepEmpty`, a field cleared is sent empty so a change clears it. */
const detailBody = (d: DetailValue, keepEmpty: boolean) => Object.fromEntries(DETAILS.flatMap((f) => { const v = (d[f] ?? '').trim(); return v || keepEmpty ? [[f, v]] : [] }))

/**
 * Adding, changing and removing ties, through the outbox (lib/sync): kept on this device first, shown at once, sent when the
 * network allows. The graph and history refresh, and an added or removed one can be taken back.
 */
export function useTieWrites() {
  const app = useApp()
  const { t } = app
  const qc = useQueryClient()
  const run = async (op: 'add' | 'update' | 'remove', payload: Record<string, unknown>, key: string, said?: string, temp?: string) => {
    // The notice comes with the change itself, not after the server's answer (the line is already shown added or gone), and its
    // Undo takes back exactly this change: before it is sent it is simply dropped, after through its own history entry.
    // Said in the same moment the screen shows it (before the change is even kept), so no older notice's Undo stands in its place.
    let kept: (id: string) => void = () => {}
    const id = new Promise<string>((r) => { kept = r })
    if (said) app.notify(said, [{ label: t('Undo'), run: async () => {
      try {
        await sync.undo(await id, (historyId) => api(`history/${historyId}/undo`, { json: {} }))
        await qc.invalidateQueries()
      } catch (e) { app.notify(undoFailure(e, t)) }
    } }])
    const answer = await sync.mutate('tie', op, payload, { key, tempId: temp, onKept: kept })
    if (answer.status === 'refused') {
      app.notify(`${t('Could not save')}: ${answer.error ?? ''}`)
      return false
    }
    await qc.invalidateQueries({ queryKey: ['graph'] })
    qc.invalidateQueries({ queryKey: ['history'] })
    return true
  }
  return {
    add: (body: Record<string, string>) => { const temp = tempId(); return run('add', body, `tie:${temp}`, t('Relationship added'), temp) },
    update: (id: string, body: Record<string, string>) => run('update', { ...body, id }, `tie:${id}`),
    // The line as this screen shows it goes along: one changed meanwhile is not removed blindly (docs/UPDATE-SAFETY.md).
    remove: (id: string) => { const tie = app.graph.ties?.find((x) => x.id === id); return run('remove', { id, ...(tie ? { seen: { tie } } : {}) }, `tie:${id}`, t('Relationship removed')) },
  }
}

/** A person's name as short as it can be while still telling the two apart. */
function useShortName() {
  const { t, byId } = useApp()
  return (id: string | undefined, other?: string) => {
    const p = id ? byId.get(id) : undefined
    if (!p) return '…'
    if (p.hidden) return t('Hidden_neuter')
    const o = other ? byId.get(other) : undefined
    return (p.givenName && p.givenName !== o?.givenName ? p.givenName : personName(p)) || t('Untitled')
  }
}

/** The kinds by category, with search, to choose one. A lock marks the kinds readers do not see unless an editor shows them. */
export function TieKindPicker({ value, anyLiving, onPick }: { value: string; anyLiving: boolean; onPick: (k: TieKind) => void }) {
  const { t } = useApp()
  const { kinds } = useTieKinds()
  const words = useTieWords()
  const [query, setQuery] = useState('')
  const q = query.trim().toLocaleLowerCase()
  const offered = kinds.filter((k) => (!k.hidden || k.id === value) && (!q || [words.label(k), words.description(k), words.category(k.category)].some((s) => s.toLocaleLowerCase().includes(q))))
  const categories = [...TIE_CATEGORIES.map((c) => c.id), ...new Set(kinds.filter((k) => !tieCategory(k.category)).map((k) => k.category))]
  const groups = categories.map((c) => [c, offered.filter((k) => k.category === c)] as const).filter(([, list]) => list.length)
  // A row cut by the edge of the list is the cue that there is more; a fade at the bottom says so while there is.
  const box = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const measure = () => { const el = box.current; if (el) setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4) }
  useEffect(measure, [groups.length, query])
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
        <input className={cn(inputClass, 'pl-8')} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Find a kind of relationship')} aria-label={t('Find a kind of relationship')} />
      </div>
      <div ref={box} onScroll={measure} style={more ? { maskImage: 'linear-gradient(to bottom, #000 calc(100% - 36px), transparent)' } : undefined} className="max-h-[min(320px,40dvh)] overflow-y-auto rounded-lg border border-border" role="group" aria-label={t('Kind of relationship')}>
        {!groups.length && <p className="px-3 py-4 text-center text-sm text-ink-soft">{t('Nothing fits: choose Other relationship and say what it was in the note.')}</p>}
        {groups.map(([category, list]) => (
          <section key={category}>
            <h4 className="sticky top-0 z-[1] bg-background px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-ink-soft">{words.category(category)}</h4>
            <ul className="p-1">
              {list.map((k) => {
                const locked = tieHiddenFromReaders({}, k, anyLiving)
                return (
                  <li key={k.id}>
                    <CardRow as="div" selected={k.id === value}>
                      <CardRowMain
                        aria-pressed={k.id === value}
                        onClick={() => onPick(k)}
                        align="start"
                        lead={<TieSwatch kind={k} className="mt-1.5" />}
                        title={<>{words.label(k)}{locked && <Lock size={12} className="ml-1 inline flex-none align-baseline text-ink-soft" aria-label={t('Hidden from readers by default')} />}</>}
                        meta={words.description(k) ? <span className="block text-xs leading-snug text-ink-soft">{words.description(k)}</span> : undefined}
                      />
                    </CardRow>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      <p className="flex items-start gap-1.5 text-xs leading-snug text-ink-soft"><Lock size={12} className="mt-0.5 flex-none" aria-hidden />{t('Kinds with a lock are hidden from readers unless an editor shows them.')}</p>
    </div>
  )
}

/**
 * One relationship: who with, which kind, which way, and what is known about it. A new one goes person, kind, direction,
 * details, in one dialog; an existing one opens with all of it filled in. A reader sees it and cannot change it.
 */
export function TieEditor({ tie, a, b, kind: presetKind, onClose }: TieEditorOpen & { onClose: () => void }) {
  const { t, canEdit, byId } = useApp()
  const { byId: kindById } = useTieKinds()
  const words = useTieWords()
  const writes = useTieWrites()
  const short = useShortName()
  const [other, setOther] = useState(tie ? tieOther(tie, a) ?? '' : b ?? '')
  const [kindId, setKindId] = useState(tie?.kind ?? presetKind ?? '')
  const kind = kindById.get(kindId)
  const [way, setWay] = useState<TieWay>(() => (tie ? wayFrom(tie, a) : fitWay('mutual', kindById.get(presetKind ?? '')?.direction)))
  const [details, setDetails] = useState<DetailValue>(() => detailsOf(tie))
  const [choosing, setChoosing] = useState(!kindId)
  const [busy, setBusy] = useState(false)
  const anyLiving = !!(byId.get(a)?.living || byId.get(other)?.living)
  const byDefault = tieHiddenFromReaders({}, kind, anyLiving)
  const ways = tieWays(kind?.direction)
  // A first step in the dates begins at the later of the two births: a relationship is not older than both people.
  const start = Math.max(0, ...[a, other].map((id) => yearOf(byId.get(id)?.birthDate || String(byId.get(id)?.birthYear ?? '')) ?? 0)) || undefined
  const needsNote = kindId === 'other' && !details.note?.trim()
  const hintId = useId()
  const rangeBad = rangeBlocks(details, detailsOf(tie))
  const ready = !!other && other !== a && !!kind && !needsNote && !rangeBad
  const nameOf = (id: string) => { const p = byId.get(id); return p && !p.hidden ? personName(p) || t('Untitled') : t('Hidden_neuter') }
  const wayLabel = (w: TieWay) => (w === 'mutual' ? t('Both ways') : w === 'forward' ? `${short(a, other)} → ${short(other, a)}` : `${short(other, a)} → ${short(a, other)}`)
  const pickKind = (k: TieKind) => { setKindId(k.id); setWay((w) => fitWay(w, k.direction)); setChoosing(false) }
  const save = async () => {
    if (!ready || busy) return
    setBusy(true)
    const ok = tie
      ? await writes.update(tie.id, { kind: kindId, direction: wayAsStored(way, a, tie), ...detailBody(details, true) })
      : await writes.add({ aId: a, bId: other, kind: kindId, direction: way, ...detailBody(details, false) })
    setBusy(false)
    if (ok) onClose()
  }
  const remove = async () => {
    if (!tie || busy) return
    setBusy(true)
    const ok = await writes.remove(tie.id)
    setBusy(false)
    if (ok) onClose()
  }
  const heading = tie && kind ? words.label(kind) : tie ? t('Unknown relationship') : t('Add relationship')
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="tie-editor flex max-h-[calc(100dvh-32px)] max-w-lg flex-col gap-3 p-4 sm:max-w-lg">
        <div className="pr-10 max-sm:pr-8">
          <DialogTitle className="font-serif text-lg font-medium">{heading}</DialogTitle>
          <DialogDescription className="text-sm text-ink-soft max-sm:sr-only">{t('A line between two people: close, distant, in conflict, one caring for the other.')}</DialogDescription>
        </div>
        {!canEdit ? (
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 text-sm">
            <div className="flex items-center gap-2.5">
              <TieSwatch kind={kind} way={way} width={36} height={12} />
              <span className="min-w-0 break-anywhere">{way === 'mutual' ? `${nameOf(a)} ↔ ${nameOf(other)}` : way === 'forward' ? `${nameOf(a)} → ${nameOf(other)}` : `${nameOf(other)} → ${nameOf(a)}`}</span>
            </div>
            {kind && words.description(kind) && <p className="mt-2 text-xs leading-snug text-ink-soft">{words.description(kind)}</p>}
            <MarkerDetailList value={details} />
          </div>
        ) : (
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-1">
            <section className="flex flex-col gap-1">
              <h3 className="text-xs font-medium text-ink-soft">{t('With whom')}</h3>
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="min-w-0 break-anywhere font-medium">{nameOf(a)}</span>
                <span aria-hidden className="text-ink-faint">—</span>
                {tie ? <span className="min-w-0 break-anywhere font-medium">{nameOf(other)}</span> : (
                  <PersonPopover exclude={[a]} onPick={setOther}>
                    <button type="button" className={cn('inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg border border-input bg-white px-2.5 text-left', !other && 'text-ink-soft')} aria-label={other ? `${t('With whom')}: ${nameOf(other)}` : t('Choose a person')}>
                      <span className="min-w-0 break-anywhere">{other ? nameOf(other) : t('Choose a person')}</span>
                      <ChevronDown size={14} className="flex-none text-ink-soft" aria-hidden />
                    </button>
                  </PersonPopover>
                )}
              </div>
            </section>
            <section className="flex flex-col gap-1">
              <h3 className="text-xs font-medium text-ink-soft">{t('Kind of relationship')}</h3>
              {choosing || !kind ? <TieKindPicker value={kindId} anyLiving={anyLiving} onPick={pickKind} /> : (
                <>
                  <button type="button" className="flex min-h-10 items-center gap-2.5 rounded-lg border border-input bg-white px-2.5 text-left hover:bg-muted" onClick={() => setChoosing(true)} aria-label={`${t('Kind of relationship')}: ${words.label(kind)}. ${t('Change')}`}>
                    <TieSwatch kind={kind} way={way} />
                    <span className="min-w-0 flex-1 break-anywhere text-sm">{words.label(kind)}</span>
                    {byDefault && <Lock size={12} className="flex-none text-ink-soft" aria-hidden />}
                    <span className="flex-none text-xs text-ink-soft underline underline-offset-2">{t('Change')}</span>
                  </button>
                  {words.description(kind) && <p className="line-clamp-2 text-xs leading-snug text-ink-soft max-sm:line-clamp-1" title={words.description(kind)}>{words.description(kind)}</p>}
                </>
              )}
            </section>
            {kind && ways.length > 0 && (
              <section className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-ink-soft" id="tie-way">{t('Direction')}</h3>
                <div role="radiogroup" aria-labelledby="tie-way" className="flex max-w-full flex-wrap gap-0.5 self-start rounded-lg border border-border p-0.5">
                  {ways.map((w) => (
                    <button key={w} type="button" role="radio" aria-checked={way === w} onClick={() => setWay(w)} className={cn('min-h-8 min-w-0 rounded-md px-2 text-[13px] sm:px-2.5 sm:text-sm', way === w ? 'bg-ink text-white' : 'text-ink-soft hover:bg-muted hover:text-ink')}>
                      <span className="break-anywhere">{wayLabel(w)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {kind && (
              <section className="flex flex-col gap-2.5">
                <MarkerDetailFields start={start} value={details} set={(patch) => setDetails((d) => ({ ...d, ...patch }))} commit={() => {}} hintId={hintId} byDefault={byDefault} hiddenNote={t('Readers and people with a view link do not see this relationship.')} />
                {needsNote && <p className="text-xs text-ink-soft">{t('Say in the note what this relationship was.')}</p>}
              </section>
            )}
          </div>
        )}
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && tie && <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-1.5 text-sm text-destructive hover:bg-muted" disabled={busy} onClick={() => void remove()}><Trash2 size={14} aria-hidden /> {t('Delete the relationship')}</button>}
            <div className="ml-auto flex gap-2">
              <button type="button" className="bar-btn" onClick={onClose}><X size={14} aria-hidden /> {canEdit ? t('Cancel') : t('Close')}</button>
              {canEdit && <button type="button" className="bar-btn on font-medium" disabled={!ready || busy} aria-describedby={rangeBad ? hintId : undefined} onClick={() => void save()}>{tie ? t('Save') : t('Add')}</button>}
            </div>
          </div>
          {/* A button that does nothing says why, instead of only looking pale. */}
          {canEdit && !ready && !busy && <p role="status" className="text-right text-xs text-ink-soft">{!other || other === a || !kind ? t('Choose a person and a kind of relationship') : rangeBad ? t('The end is before the start') : t('Say in the note what this relationship was.')}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * A card's relationships, after its markers: each row the other person's face and name, then the line as the chart draws
 * it (its arrows say which way), the kind and the years. A tap on the row opens the relationship; a tap on the face opens
 * that person's card. Empty, it is one button to add the first.
 */
export function TieList({ person }: { person: Person }) {
  const { t, canEdit, graph } = useApp()
  const { byId } = useTieKinds()
  const adding = useTieEditorOpen((o) => !o.tie && o.a === person.id && !o.b)
  const list = useMemo(() => tiesOf(graph.ties, person.id, (k) => byId.get(k)?.position ?? Number.MAX_SAFE_INTEGER), [graph.ties, person.id, byId])
  if (!list.length && !canEdit) return null
  const add = () => openTieEditor({ a: person.id })
  return (
    <section aria-labelledby={`ties-${person.id}`} className="tie-list">
      <GenoHeading id={`ties-${person.id}`} title={t('Relationships')}>
        {canEdit && list.length > 0 && <DialogControl icon={Plus} label={t('Add relationship')} aria-haspopup="dialog" aria-expanded={adding} onClick={add} />}
      </GenoHeading>
      {list.length ? (
        <ul className="flex flex-col">
          {list.map((tie) => <TieRow key={tie.id} tie={tie} person={person} />)}
        </ul>
      ) : <EmptyAdd label={t('Add relationship')} hint={t('Close, distant, in conflict, caring')} open={adding} onClick={add} />}
    </section>
  )
}

function TieRow({ tie, person }: { tie: Tie; person: Person }) {
  const { t, canEdit, byId, focus, dates } = useApp()
  const { byId: kinds } = useTieKinds()
  const words = useTieWords()
  const writes = useTieWrites()
  const kind = kinds.get(tie.kind)
  const otherId = tieOther(tie, person.id) ?? ''
  const other = byId.get(otherId)
  const seen = !!other && !other.hidden
  const name = seen ? personName(other) || t('Untitled') : t('Hidden_neuter')
  const way = wayFrom(tie, person.id)
  const years = yearsWithDoubt(tieYears(tie, dates), tie.certainty)
  const label = kind ? words.label(kind) : t('Unknown relationship')
  const hidden = canEdit && tieHiddenFromReaders(tie, kind, !!(person.living || other?.living))
  const said = (way === 'mutual' ? t('with {name}') : way === 'forward' ? t('towards {name}') : t('from {name}')).replace('{name}', () => name)
  const face = seen
    ? <img src={avatarUrl(other)} alt="" className="size-8 rounded-full bg-muted object-cover" />
    : <span className="size-8 rounded-full border border-dashed border-input" />
  // Pointing at the row (or focusing it, or pressing it with a finger) lights this line and its two people on the chart.
  const point = useRowChartFocus(() => focusTie(tie.id, [tie.aId, tie.bId]))
  return (
    <CardRow data-tie={tie.id} actions={canEdit && <DialogControl icon={Trash2} label={`${t('Remove the relationship')}: ${label}`} className="hover:!text-destructive" onClick={() => void writes.remove(tie.id)} />} {...point}>
      {seen
        ? <button type="button" className="tie-face crow-lead-btn" aria-label={`${t('Open the card')}: ${name}`} onClick={() => focus(otherId, { center: true })}>{face}</button>
        : <span className="crow-lead-btn" aria-hidden>{face}</span>}
      <CardRowMain
        className="geno-tie"
        aria-haspopup="dialog"
        onClick={() => openTieEditor({ tie, a: person.id })}
        aria-label={[label, said, years, tie.note, hidden ? t('Seen only by editors') : ''].filter(Boolean).join(', ')}
        title={name}
        lines={2}
        trail={hidden ? <EyeOff size={12} className="flex-none text-ink-faint" aria-hidden /> : undefined}
        meta={<RowMeta>
          <TieSwatch kind={kind} way={way} width={22} height={9} />
          <span className="min-w-0 truncate">{label}</span>
          {years && <span aria-hidden className="flex-none text-ink-faint">·</span>}
          {years && <span className="flex-none tabular-nums">{years}</span>}
        </RowMeta>}
      >
        {tie.note && <span className="crow-meta"><span className="min-w-0 truncate">{tie.note}</span></span>}
      </CardRowMain>
    </CardRow>
  )
}
