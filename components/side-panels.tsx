'use client'
import { Fragment, startTransition, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Bot, Contact, FileText, Image as ImageIcon, KeyRound, Landmark, Link2, MapPin, Mic, PenLine, ScrollText, Search, Tag, User, UserMinus, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { api, undoFailure, useApp, useDates, useWrite } from '@/lib/client'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { personName, type HistoryEntry, type HistoryKind } from '@/lib/types'
import { IconButton } from '@/components/ui/icon-button'
import { ACTIONS, type Action } from '@/components/ui/actions'
import { ActionIcon } from '@/components/ui/action-button'
import { Panel, PanelBody, PanelHeader } from '@/components/ui/panel'
import { undoTarget, useUndoRedo } from './undo-keys'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { qk } from '@/lib/query-keys'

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

/** A round button of an icon alone, quiet until its row is pointed at. Under a finger there is no tooltip, so the same actions are written out (TextAction) and these are not drawn. */
function RowAction({ action, label, hint, disabled, onClick }: { action: Action; label: string; hint?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <IconButton
      action={action} size="xs" title={label} aria-label={label} data-hint={hint} disabled={disabled} onClick={onClick}
      className="flex-none rounded-full text-ink-soft transition-[color,background-color,opacity] hover:bg-accent hover:text-ink motion-reduce:transition-none pointer-coarse:hidden [@media(hover:hover)]:opacity-45 [@media(hover:hover)]:group-focus-within/row:opacity-100 [@media(hover:hover)]:group-hover/row:opacity-100"
    />
  )
}

/** The same action as a RowAction, for a finger: a small button with its name written on it. */
function TextAction({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="pill" disabled={disabled} onClick={onClick} className="font-medium hover:bg-accent">
      {label}
    </Button>
  )
}

/**
 * Who changed what, newest first, and one press to take it back. The changes take the whole width; the two ways back are small
 * buttons at the side. `selfId` is the person whose card this is: their own name is not a link to where one already is.
 */
export function HistoryList({ rows, selfId, search }: { rows: HistoryEntry[]; selfId?: string; search?: boolean }) {
  const { t, me, canEdit, lang, focus, byId, notify, confirm } = useApp()
  const qc = useQueryClient()
  const done = () => { qc.invalidateQueries() }
  const fail = (e: unknown) => notify(undoFailure(e, t))
  const undo = useWrite((id: string) => api(`history/${id}/undo`, { json: {} }).then(done, fail))
  const rollback = useWrite((id: string) => api(`history/${id}/rollback`, { json: {} }).then(done, fail))
  const undoPerson = useWrite(({ id, personId }: { id: string; personId: string }) => api(`history/${id}/undo-person`, { json: { personId } }).then(done, fail))
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [query, setQuery] = useState('')
  const fmt = useDates()
  const day = (at: number) => {
    const d = new Date(at).toDateString()
    if (d === new Date().toDateString()) return t('Today')
    if (d === new Date(Date.now() - 86_400_000).toDateString()) return t('Yesterday')
    return fmt.moment(at)
  }
  // The line that took a change back, by the change: pressing "bring back" takes that line back in turn.
  const undoneBy = useMemo(() => new Map(rows.filter((r) => r.undoOf && !r.undoneAt).map((r) => [r.undoOf!, r.id])), [rows])
  const words = query.trim().toLocaleLowerCase(lang)
  const shown = useMemo(() => {
    if (!words) return rows
    const text = (r: HistoryEntry) => [r.summary, r.actorName, ...(r.people ?? []).map((p) => p.name), ...(r.details ?? []).flatMap((d) => [d.label, d.before, d.after])].filter(Boolean).join('\n').toLocaleLowerCase(lang)
    return rows.filter((r) => text(r).includes(words))
  }, [rows, words, lang])
  // The first screenful is drawn with the sheet; the rest follows in small steps, so a long history does not hold the sheet back.
  const [cap, setCap] = useState(24)
  useEffect(() => {
    if (cap >= shown.length) return
    const timer = setTimeout(() => startTransition(() => setCap((c) => c + 40)), 50)
    return () => clearTimeout(timer)
  }, [cap, shown.length])
  const askRollback = async (r: HistoryEntry) => {
    // Everything newer plus this entry, in the same order the server takes them back; counted in the whole list, whatever the search shows.
    const count = rows.slice(0, rows.indexOf(r) + 1).filter((x) => !x.undoneAt && !x.undoOf).length
    // A card lists one person's changes, and the archive goes back as a whole.
    const note = selfId ? t('Every later change in the archive is rolled back too, not only this person\'s.') : t('Changes to roll back: {n}').replace('{n}', String(count))
    const ok = await confirm(t('Return the archive to how it was before this change?'), t('Roll back'), note)
    if (ok) rollback.mutate(r.id)
  }
  const open1 = (id: string) => (e: MouseEvent) => {
    // A new tab or window is the browser's to open: the address leads to the same card.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    focus(id, { center: true })
  }
  const nameLink = (id: string, name: string, key?: number) => (
    <a key={key} href={`?p=${id}`} onClick={open1(id)} className="rounded-sm font-medium text-ink underline decoration-[color-mix(in_oklab,var(--ink)_28%,transparent)] decoration-1 underline-offset-[3px] hover:decoration-ink">{name}</a>
  )
  const busy = undo.isPending || rollback.isPending || undoPerson.isPending

  return (
    <>
      {search && rows.length > 6 && (
        <Input type="search" size="sm" className="mb-1" leading={<Search />} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search the history')} aria-label={t('Search the history')} />
      )}
      {!rows.length && <EmptyState title={t('No changes yet')} />}
      {!!rows.length && !shown.length && <EmptyState className="py-2" title={t('No change matches the search')} />}
      {shown.slice(0, cap).map((r, i) => {
        const first = i === 0 || day(shown[i - 1].at) !== day(r.at)
        const last = i === shown.length - 1 || day(shown[i + 1].at) !== day(r.at)
        const Icon = KIND_ICON[r.kind ?? (r.undoOf ? 'undo' : 'other')] ?? PenLine
        const live = !r.undoneAt && !r.undoOf
        const back = r.undoneAt && !r.undoOf ? undoneBy.get(r.id) : undefined
        // Whoever the entry names and the reader may open: the people it changed, then the people it is about.
        const known: Named[] = [...(r.people ?? []), ...r.personIds.map((id) => ({ id, name: byId.has(id) ? personName(byId.get(id)!) : '' }))].filter((p) => byId.has(p.id) && p.id !== selfId)
        const named = withNames(r.summary, known, nameLink)
        const only = !named.found && r.personIds.length === 1 && r.personIds[0] !== selfId && byId.has(r.personIds[0]) ? r.personIds[0] : undefined
        const people = r.people && r.people.length > 1 ? r.people : []
        const lines = people.length + (r.details?.length ?? 0)
        const all = !!open[r.id] || lines <= LINES + 1
        const room = all ? lines : LINES
        return (
          <Fragment key={r.id}>
            {first && (
              <h4 className="sticky top-0 z-[1] -mx-3 flex items-center gap-2 bg-[#fffdf8] px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-[.06em] text-ink-soft">
                {day(r.at)}<span aria-hidden="true" className="h-px flex-1 bg-border" />
              </h4>
            )}
            <div className="group/row relative flex items-start gap-2 py-1.5">
              {/* The thread that runs through a day's changes, from one mark to the next. */}
              {!last && <span aria-hidden="true" className="absolute bottom-[-6px] left-[13.5px] top-[34px] w-px bg-border" />}
              <span aria-hidden="true" className={cn('grid size-7 flex-none place-items-center rounded-full border border-border bg-paper text-ink-soft', r.undoneAt && 'opacity-60')}><Icon size={14} /></span>
              <div className={cn('min-w-0 flex-1 pt-[3px]', r.undoneAt && 'text-ink-soft')}>
                <p className={cn('text-sm leading-snug break-anywhere', r.undoneAt && 'line-through decoration-[color-mix(in_oklab,var(--ink)_35%,transparent)] [&_a]:text-ink-soft')}>
                  {only ? nameLink(only, r.summary) : named.nodes}
                </p>
                {lines > 0 && (
                  <div className="mt-1 space-y-0.5 text-xs leading-snug text-ink-soft">
                    {people.slice(0, room).map((p) => (
                      <div key={p.id} className="break-anywhere">
                        {t(PERSON_WORD[p.change])}: {byId.has(p.id) && p.id !== selfId ? nameLink(p.id, p.name) : <span className="text-ink">{p.name}</span>}
                        {canEdit && live && (
                          <IconButton action="undo" size="xs" className="ml-1 inline-grid size-5 !min-h-0 !min-w-0 rounded-full align-middle text-ink-faint hover:bg-accent hover:text-ink pointer-coarse:size-8 [&_svg]:size-[11px]" aria-label={`${t('Roll back only this person')}: ${p.name}`} title={t('Roll back only this person')} disabled={busy} onClick={() => undoPerson.mutate({ id: r.id, personId: p.id })} />
                        )}
                      </div>
                    ))}
                    {r.details?.slice(0, Math.max(0, room - people.length)).map((d, j) => (
                      // Running text, not columns: a long value wraps word by word under its label.
                      <div key={j} className="break-anywhere">
                        {d.label}{(d.before || d.after) && ': '}
                        {d.before && <s className="decoration-[color-mix(in_oklab,var(--ink)_35%,transparent)]">{d.before}</s>}
                        {d.before && d.after && <ArrowRight size={11} className="mx-1 inline align-[-1px]" aria-hidden="true" />}
                        {d.after && <span className="text-ink">{d.after}</span>}
                      </div>
                    ))}
                    {lines > LINES + 1 && (
                      <Button type="button" aria-expanded={all} variant="link" className="text-left font-medium" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}>
                        {all ? t('Collapse') : `${t('More')}: ${lines - LINES}`}
                      </Button>
                    )}
                  </div>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-soft">
                  <span className="break-anywhere">{r.actorName}</span>
                  {r.byAgent && <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 leading-[1.5]"><Bot size={11} aria-hidden="true" />{t('agent')}</span>}
                  <span className="whitespace-nowrap"><span aria-hidden="true">· </span><time dateTime={new Date(r.at).toISOString()} title={fmt.stamp(r.at)} className="tabular-nums">{fmt.time(r.at)}</time></span>
                  {!!r.undoneAt && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-1.5 leading-[1.5] text-ink-soft"><ActionIcon action="undo" size={11} />{t('Rolled back')}</span>}
                </div>
                {canEdit && (live || back) && (
                  <div className="mt-1.5 hidden flex-wrap gap-2 pointer-coarse:flex">
                    {live && <TextAction label={t('Undo')} disabled={busy} onClick={() => undo.mutate(r.id)} />}
                    {live && me.role === 'owner' && <TextAction label={t('Roll back to here')} disabled={busy} onClick={() => askRollback(r)} />}
                    {back && <TextAction label={t('Bring this change back')} disabled={busy} onClick={() => undo.mutate(back)} />}
                  </div>
                )}
              </div>
              {canEdit && (live || back) && (
                <div className="-mr-1 flex flex-none items-center gap-0.5 pointer-coarse:hidden">
                  {live && <RowAction action="undo" label={t('Roll back this change')} hint={t('Puts things back as they were before it. The rollback stays in the history too.')} disabled={busy} onClick={() => undo.mutate(r.id)} />}
                  {live && me.role === 'owner' && <RowAction action="restore" label={t('Roll back to this point')} hint={t('Takes back this change and every change after it. You will be asked first.')} disabled={busy} onClick={() => askRollback(r)} />}
                  {back && <RowAction action="redo" label={t('Bring this change back')} disabled={busy} onClick={() => undo.mutate(back)} />}
                </div>
              )}
            </div>
          </Fragment>
        )
      })}
    </>
  )
}

/**
 * Undo and Redo of the person's own last change, the same as Ctrl+Z and Ctrl+Shift+Z (components/undo-keys.ts): what they would
 * act on is read from the history shown, so a button with nothing to do is off and says so.
 */
function UndoRedo({ rows }: { rows: HistoryEntry[] }) {
  const { t, me, canEdit } = useApp()
  const run = useUndoRedo()
  if (!canEdit || me.guest) return null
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
  const { t } = useApp()
  const { data: rows = [] } = useQuery({ queryKey: qk.history, queryFn: () => api<HistoryEntry[]>('history') })
  return (
    <Panel label={t('History')} onClose={onClose} className="w-[26rem] !bg-[#fffdf8]">
      <PanelHeader title={t('History')} actions={<UndoRedo rows={rows} />} onClose={onClose} />
      {/* The sheet stops above the bottom bars on a phone; the last entries scroll clear of them and fade out at the edge. */}
      <PanelBody className="max-sm:pb-[68px] [mask-image:linear-gradient(to_bottom,#000_calc(100%-28px),transparent)]"><HistoryList rows={rows} search /></PanelBody>
    </Panel>
  )
}

/** A person's own changes, for the card. */
export function PersonHistory({ personId }: { personId: string }) {
  const { data: rows = [] } = useQuery({ queryKey: qk.historyOf(personId), queryFn: () => api<HistoryEntry[]>(`persons/${personId}/history`) })
  return <div className="px-3 pb-3"><HistoryList rows={rows} selfId={personId} /></div>
}
