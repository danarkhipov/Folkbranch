'use client'
import { may } from '@/lib/access/policy'
import { Fragment, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Bot, Contact, FileText, Image as ImageIcon, KeyRound, Landmark, Link2, MapPin, Mic, PenLine, ScrollText, Tag, User, UserMinus, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { api, useApp, useDates, useT } from '@/lib/client'
import { cn } from '@/lib/utils'
import { useHistoryFilters } from './history/filters'
import { PageIcon } from './page-icon'
import { personName, type HistoryEntry, type HistoryKind } from '@/lib/types'
import { HistoryActions, useHistoryActions } from './history/actions'
import { IconButton } from '@/components/ui/icon-button'
import { requestCardTab } from '@/lib/card-tab'
import { wordDiff } from '@/lib/history-diff'
import { ACTIONS } from '@/components/ui/actions'
import { ActionIcon } from '@/components/ui/action-button'
import { Panel, PanelBody, PanelHeader } from '@/components/ui/panel'
import { undoTarget, useUndoRedo } from './undo-keys'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

const PERSON_WORD = { added: 'Person added', updated: 'Changed', removed: 'Person deleted' } as const
const KIND_ICON: Record<HistoryKind, LucideIcon> = {
  person: User, 'person-added': UserPlus, 'person-removed': UserMinus, people: Users, relation: Link2, page: FileText, photo: ImageIcon, story: Mic,
  place: MapPin, source: Landmark, contact: Contact, chronicle: ScrollText, marker: Tag, access: KeyRound, undo: ACTIONS.undo.icon, redo: ACTIONS.redo.icon, other: PenLine,
}
/** An entry shows this many lines of what changed; an import of a whole family folds the rest away. */
const LINES = 4

type Named = { id: string; name: string }

/** The line with every name it mentions wrapped by `link`. Two people of one name are taken in the order they are listed. */
function withNames(text: string, people: Named[], link: (id: string, name: string, key: number) => ReactNode): { nodes: ReactNode[]; found: number } {
  const ids = new Map<string, string[]>()
  for (const p of people) if (p.name.length > 1 && !ids.get(p.name)?.includes(p.id)) ids.set(p.name, [...(ids.get(p.name) ?? []), p.id])
  // The longest first: "Anna Petrova" is not cut short by an "Anna".
  const names = [...ids.keys()].sort((a, b) => b.length - a.length)
  const seen = new Map<string, number>()
  const nodes: ReactNode[] = []
  let rest = text, found = 0
  while (rest) {
    let at = -1, name = ''
    for (const n of names) {
      const i = rest.indexOf(n)
      if (i >= 0 && (at < 0 || i < at)) { at = i; name = n }
    }
    if (at < 0) break
    if (at) nodes.push(rest.slice(0, at))
    const turn = seen.get(name) ?? 0
    seen.set(name, turn + 1)
    const all = ids.get(name)!
    nodes.push(link(all[Math.min(turn, all.length - 1)], name, found++))
    rest = rest.slice(at + name.length)
  }
  if (rest) nodes.push(rest)
  return { nodes, found }
}

function ProseChange({ before, after }: { before: string; after: string }) {
  const t = useT()
  const [expanded, setExpanded] = useState(false)
  const parts = useMemo(() => wordDiff(before, after), [before, after])
  const long = before.length + after.length > 500 || (before + after).split('\n').length > 8
  // Centre the preview on the first correction. A large replacement still shows both readings.
  const preview = long && !expanded
  const first = parts.findIndex(({ kind }) => kind !== 'same')
  const visible = preview ? parts.slice(0, first + 3).map(({ kind, text }, i) => {
    if (i === 0 && kind === 'same' && text.length > 48) return { kind, text: '…' + Array.from(text.slice(-96)).slice(-48).join('') }
    return { kind, text: text.length > 120 ? Array.from(text.slice(0, 240)).slice(0, 120).join('') + '…' : text }
  }) : parts
  return (
    <div className="text-sm leading-5 text-ink">
      <div className={cn('break-anywhere', !preview && 'whitespace-pre-wrap')}>
        {visible.map(({ kind, text }, i) => {
          if (kind === 'del') return <del key={i} className="bg-red-100 text-red-900">{text}</del>
          if (kind === 'ins') return <ins key={i} className="ml-0.5 bg-green-100 text-green-900 underline-offset-2">{text}</ins>
          return text
        })}
        {visible.length < parts.length && '…'}
      </div>
      {long && <Button type="button" variant="link" aria-expanded={expanded} size="sm" onClick={() => setExpanded(!expanded)}>{expanded ? t('Collapse') : t('Show full text')}</Button>}
    </div>
  )
}

const historyTabs: Partial<Record<HistoryKind, string>> = { page: 'pages', story: 'stories', marker: 'genogram', photo: 'photos', relation: 'family', person: 'details' }

/** Who changed what, newest first. The card omits its own name. */
export function HistoryList({ rows: firstPage, selfId }: { rows: HistoryEntry[]; selfId?: string }) {
  const { t, me, canEdit, focus, byId } = useApp()
  const { controls, shown, navigation, rows } = useHistoryFilters(firstPage, selfId)
  const { ask, busy, confirmation } = useHistoryActions(rows)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const fmt = useDates()
  const day = (at: number) => {
    const d = new Date(at).toDateString()
    if (d === new Date().toDateString()) return [t('Today'), fmt.moment(at)].join(' · ')
    if (d === new Date(Date.now() - 86_400_000).toDateString()) return [t('Yesterday'), fmt.moment(at)].join(' · ')
    return fmt.moment(at)
  }
  // The line that took a change back, by the change: pressing "bring back" takes that line back in turn.
  const undoneBy = useMemo(() => new Map(rows.filter((r) => r.undoOf && !r.undoneAt).map((r) => [r.undoOf!, r.id])), [rows])
  const open1 = (id: string, entry?: HistoryEntry) => (e: MouseEvent) => {
    // A new tab or window is the browser's to open: the address leads to the same card.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    const tab = entry?.kind && historyTabs[entry.kind]
    if (tab) requestCardTab({ personId: id, tab, pageId: entry?.pageId })
    if (id !== selfId) focus(id, { center: true })
  }
  const nameLink = (id: string, name: string, key?: number, entry?: HistoryEntry) => (
    <a key={key} href={`?p=${id}`} onClick={open1(id, entry)} className="rounded-sm focus:not-focus-visible:outline-none font-medium text-ink decoration-1 underline-offset-[3px] hover:underline">{name}</a>
  )
  const editable = canEdit && may(me, 'history.undo')
  return (
    <>
      {controls}
      {navigation}
      {confirmation}
      {!rows.length && <EmptyState title={t('No changes yet')} />}
      {!!rows.length && !shown.length && <EmptyState className="py-2" title={t('No change matches the search')} />}
      {shown.map((r, i) => {
        const first = i === 0 || day(shown[i - 1].at) !== day(r.at)
        const last = i === shown.length - 1 || day(shown[i + 1].at) !== day(r.at)
        const Icon = KIND_ICON[r.kind ?? (r.undoOf ? 'undo' : 'other')] ?? PenLine
        const live = !r.undoneAt && !r.undoOf
        const back = r.undoneAt && !r.undoOf ? undoneBy.get(r.id) : undefined
        // Whoever the entry names and the reader may open: the people it changed, then the people it is about.
        const known: Named[] = [...(r.people ?? []), ...r.personIds.map((id) => ({ id, name: byId.has(id) ? personName(byId.get(id)!) : '' }))].filter((p) => byId.has(p.id) && p.id !== selfId)
        const own = selfId && r.personIds.length === 1 && r.personIds[0] === selfId && byId.has(selfId) ? personName(byId.get(selfId)!) : ''
        const fieldOnly = !!own && !!r.details?.length && (r.kind === 'person' || r.kind === 'marker')
        const summary = fieldOnly ? '' : own && r.summary.startsWith(own + ': ') ? r.summary.slice(own.length + 2) : r.summary
        const named = withNames(summary, known, (id, name, key) => nameLink(id, name, key, r))
        const only = !named.found && r.personIds.length === 1 && r.personIds[0] !== selfId && byId.has(r.personIds[0]) ? r.personIds[0] : undefined
        const people = r.people && r.people.length > 1 ? r.people : []
        const lines = people.length + (r.details?.length ?? 0)
        const all = !!open[r.id] || lines <= LINES + 1
        const room = all ? lines : LINES
        const metadata = (
          <div className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-soft">
            {/* A reader is not told whose account it was. */}
            {r.actorName && <span className="break-anywhere">{r.actorName}</span>}
            {r.byAgent && <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 leading-[1.5]"><Bot size={11} aria-hidden="true" />{t('agent')}</span>}
            <span className="whitespace-nowrap">{(r.actorName || r.byAgent) && <span aria-hidden="true">· </span>}<time dateTime={new Date(r.at).toISOString()} title={fmt.stamp(r.at)} className="tabular-nums">{fmt.time(r.at)}</time></span>
            {!!r.undoneAt && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-1.5 leading-[1.5] text-ink-soft"><ActionIcon action="undo" size={11} />{t('Rolled back')}</span>}
          </div>
        )
        return (
          <Fragment key={r.id}>
            {first && (
              <h4 className="sticky top-0 z-[1] -mx-3 flex items-center gap-2 bg-background px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-[.06em] text-ink-soft">
                {day(r.at)}<span aria-hidden="true" className="h-px flex-1 bg-border" />
              </h4>
            )}
            <div className="group/row relative flex items-start gap-2 py-2">
              {/* The thread that runs through a day's changes, from one mark to the next. */}
              {!last && <span aria-hidden="true" className="absolute bottom-[-8px] left-[13.5px] top-[36px] w-px bg-border" />}
              <span aria-hidden="true" className={cn('grid size-7 flex-none place-items-center rounded-full border border-border bg-paper text-ink-soft', r.undoneAt && 'opacity-60')}>{r.kind === 'page' ? <PageIcon icon={r.pageIcon} /> : <Icon size={14} />}</span>
              <div className={cn('min-w-0 flex-1 pt-[3px]', r.undoneAt && 'text-ink-soft')}>
                {summary && <p className={cn('text-sm leading-snug break-anywhere', r.undoneAt && 'line-through decoration-[color-mix(in_oklab,var(--ink)_35%,transparent)] [&_a]:text-ink-soft')}>
                  {only ? nameLink(only, summary, 0, r) : own && selfId && r.kind && historyTabs[r.kind] ? nameLink(selfId, summary, 0, r) : named.nodes}
                </p>}
                {lines > 0 && (
                  <div className={cn('space-y-1 text-sm leading-snug text-ink-soft', summary && 'mt-0.5')}>
                    {people.slice(0, room).map((p) => (
                      <div key={p.id} className="break-anywhere">
                        {t(PERSON_WORD[p.change])}: {byId.has(p.id) && p.id !== selfId ? nameLink(p.id, p.name) : <span className="text-ink">{p.name}</span>}
                        {editable && live && (
                          <IconButton action="undo" size="xs" className="ml-1 align-middle" aria-label={`${t('Roll back only this person')}: ${p.name}`} title={t('Roll back only this person')} disabled={busy} onClick={() => ask({ kind: 'person', entry: r, person: p })} />
                        )}
                      </div>
                    ))}
                    {r.details?.slice(0, Math.max(0, room - people.length)).map((d, j) => (
                      // Running text, not columns: a long value wraps word by word under its label.
                      <div key={j} className="flex flex-wrap items-baseline gap-x-2">
                        <div className="min-w-0 break-anywhere">
                          {fieldOnly && selfId ? nameLink(selfId, d.label, j, r) : d.label}
                          {d.prose || (d.before?.length ?? 0) + (d.after?.length ?? 0) > 100 ? <ProseChange before={d.before ?? ''} after={d.after ?? ''} /> : <>
                            {(d.before || d.after) && ': '}
                            {d.before && <s className="decoration-[color-mix(in_oklab,var(--ink)_35%,transparent)]">{d.before}</s>}
                            {d.before && d.after && <ArrowRight size={11} className="mx-1 inline align-[-1px]" aria-hidden="true" />}
                            {d.after && <span className="text-ink">{d.after}</span>}
                          </>}
                        </div>
                      </div>
                    ))}
                    {lines > LINES + 1 && (
                      <Button type="button" aria-expanded={all} variant="link" className="text-left font-medium" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}>
                        {all ? t('Collapse') : `${t('More')}: ${lines - LINES}`}
                      </Button>
                    )}
                  </div>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-2">
                  {metadata}
                  {editable && (live || back) && <HistoryActions archive={!selfId} entry={r} back={back} busy={busy} ask={ask} />}
                </div>
              </div>
            </div>
          </Fragment>
        )
      })}
      {shown.length > 8 && navigation}
    </>
  )
}

/**
 * Undo and Redo of the person's own last change, the same as Ctrl+Z and Ctrl+Shift+Z (components/undo-keys.ts): what they would
 * act on is read from the history shown, so a button with nothing to do is off and says so.
 */
function UndoRedo({ rows }: { rows: HistoryEntry[] }) {
  const { t, me } = useApp()
  const run = useUndoRedo()
  if (!may(me, 'draft.review')) return null
  const mine = rows.filter((h) => h.userId === me.id)
  const canUndo = !!undoTarget(mine, false), canRedo = !!undoTarget(mine, true)
  return (
    <>
      <IconButton action="undo" disabled={!canUndo} title={canUndo ? undefined : t('Nothing to undo')} onClick={() => void run(false)} />
      <IconButton action="redo" disabled={!canRedo} title={canRedo ? undefined : t('Nothing to redo')} onClick={() => void run(true)} />
    </>
  )
}

export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const t = useT()
  const asked = useQuery({ queryKey: qk.history, queryFn: () => api<HistoryEntry[]>('history') })
  const rows = asked.data ?? []
  return (
    <Panel id="side-history" label={t('History')} onClose={onClose} className="w-[26rem] !bg-background">
      <PanelHeader title={t('History')} actions={<UndoRedo rows={rows} />} onClose={onClose} />
      {/* The sheet stops above the bottom bars on a phone; the last entries scroll clear of them and fade out at the edge. */}
      <PanelBody className="max-sm:pb-[68px] [mask-image:linear-gradient(to_bottom,#000_calc(100%-28px),transparent)]">{unanswered(asked) ? <NoAnswer query={asked} /> : <HistoryList rows={rows} />}</PanelBody>
    </Panel>
  )
}

/** A person's own changes, for the card. */
export function PersonHistory({ personId }: { personId: string }) {
  const asked = useQuery({ queryKey: qk.historyOf(personId), queryFn: () => api<HistoryEntry[]>(`persons/${personId}/history`) })
  return <div className="px-3 pb-3">{unanswered(asked) ? <NoAnswer query={asked} className="pt-2" /> : <HistoryList key={personId} rows={asked.data ?? []} selfId={personId} />}</div>
}
