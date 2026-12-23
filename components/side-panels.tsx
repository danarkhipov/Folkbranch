'use client'
import { Fragment, startTransition, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Bot, Contact, FileText, Image as ImageIcon, KeyRound, Landmark, Link2, MapPin, Mic, PenLine, ScrollText, Tag, User, UserMinus, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { api, undoFailure, useApp, useDates, useWrite } from '@/lib/client'
import { cn } from '@/lib/utils'
import { SearchField } from '@/components/ui/search-field'
import { PageIcon } from './page-icon'
import { personName, type HistoryEntry, type HistoryKind } from '@/lib/types'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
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
  const { t } = useApp()
  const [expanded, setExpanded] = useState(false)
  const parts = useMemo(() => wordDiff(before, after), [before, after])
  // Centre the excerpt on the first edit, even if it is at the very end of the paragraph.
  const long = parts.reduce((n, part) => n + part.text.length, 0) > 48 || /\n/.test(before + after)
  const preview = long && !expanded
  // Keep the disclosure in the text flow. Give both sides space even for a wholesale replacement.
  const change = parts.findIndex((part) => part.kind !== 'same')
  const excerpt = preview ? parts.slice(0, change + 2).map(({ kind, text }, i) => {
    if (kind === 'same' && i === 0) return { kind, text: text.length > 14 ? '…' + text.slice(-14).replace(/^\S*\s/, '') : text }
    return { kind, text: text.length > 16 ? Array.from(text.slice(0, 32)).slice(0, 15).join('') + '…' : text }
  }) : parts
  return (
    <div className="text-[13px] leading-5 text-ink">
      <span className={cn(expanded && 'whitespace-pre-wrap')}>
        {excerpt.map(({ kind, text }, i) => {
          if (kind === 'del') return <del key={i} className="bg-red-100 text-red-900">{text}</del>
          if (kind === 'ins') return <ins key={i} className="ml-0.5 bg-green-100 text-green-900 underline-offset-2">{text}</ins>
          return text
        })}
        {preview && !excerpt.at(-1)?.text.endsWith('…') && '…'}
      </span>
      {long && <Button type="button" variant="link" aria-expanded={expanded} className="ms-1 inline-flex min-h-0 py-0 text-xs leading-5 text-ink-soft focus:not-focus-visible:outline-none" onClick={() => setExpanded(!expanded)}>{expanded ? t('Collapse') : t('Show full text')}</Button>}
    </div>
  )
}

const historyTabs: Partial<Record<HistoryKind, string>> = { page: 'pages', story: 'stories', marker: 'genogram', photo: 'photos', relation: 'family', person: 'details' }

/** Who changed what, newest first. The card omits its own name. */
export function HistoryList({ rows, selfId, search }: { rows: HistoryEntry[]; selfId?: string; search?: boolean }) {
  const { t, me, canEdit, lang, focus, byId, notify, confirm, undoEntry } = useApp()
  const qc = useQueryClient()
  const done = () => { qc.invalidateQueries() }
  const fail = (e: unknown) => notify(undoFailure(e, t))
  const undo = useWrite(({ id, redo, summary }: { id: string; redo?: boolean; summary?: string }) => undoEntry(id, { redo, summary }))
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
  // Paint the first few entries with the sheet. Render the rest in batches that leave time for input.
  const [cap, setCap] = useState(8)
  useEffect(() => {
    if (cap >= shown.length) return
    const timer = setTimeout(() => startTransition(() => setCap((c) => c + 24)), 50)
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
  const open1 = (id: string, entry?: HistoryEntry) => (e: MouseEvent) => {
    // A new tab or window is the browser's to open: the address leads to the same card.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    const tab = entry?.kind && historyTabs[entry.kind]
    if (tab) requestCardTab({ personId: id, tab, pageId: entry?.pageId })
    if (id !== selfId) focus(id, { center: true })
  }
  const nameLink = (id: string, name: string, key?: number, entry?: HistoryEntry) => (
    <a key={key} href={`?p=${id}`} onClick={open1(id, entry)} className="rounded-sm focus:not-focus-visible:outline-none font-medium text-ink underline decoration-[color-mix(in_oklab,var(--ink)_28%,transparent)] decoration-1 underline-offset-[3px] hover:decoration-ink">{name}</a>
  )
  const busy = undo.isPending || rollback.isPending || undoPerson.isPending

  return (
    <>
      {search && rows.length > 6 && (
        <SearchField className="mb-1" value={query} onValueChange={setQuery} placeholder={t('Search the history')} aria-label={t('Search the history')} />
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
            <span className="break-anywhere">{r.actorName}</span>
            {r.byAgent && <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 leading-[1.5]"><Bot size={11} aria-hidden="true" />{t('agent')}</span>}
            <span className="whitespace-nowrap"><span aria-hidden="true">· </span><time dateTime={new Date(r.at).toISOString()} title={fmt.stamp(r.at)} className="tabular-nums">{fmt.time(r.at)}</time></span>
            {!!r.undoneAt && <span className="inline-flex items-center gap-1 rounded-full bg-accent px-1.5 leading-[1.5] text-ink-soft"><ActionIcon action="undo" size={11} />{t('Rolled back')}</span>}
          </div>
        )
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
              <span aria-hidden="true" className={cn('grid size-7 flex-none place-items-center rounded-full border border-border bg-paper text-ink-soft', r.undoneAt && 'opacity-60')}>{r.kind === 'page' ? <PageIcon icon={r.pageIcon} /> : <Icon size={14} />}</span>
              <div className={cn('min-w-0 flex-1 pt-[3px]', r.undoneAt && 'text-ink-soft')}>
                {summary && <div className="flex flex-wrap items-baseline gap-x-2">
                  <p className={cn('text-sm leading-snug break-anywhere', r.undoneAt && 'line-through decoration-[color-mix(in_oklab,var(--ink)_35%,transparent)] [&_a]:text-ink-soft')}>
                    {only ? nameLink(only, summary, 0, r) : own && selfId && r.kind && historyTabs[r.kind] ? nameLink(selfId, summary, 0, r) : named.nodes}
                  </p>
                  {metadata}
                </div>}
                {lines > 0 && (
                  <div className={cn('space-y-0.5 text-xs leading-snug text-ink-soft', summary && 'mt-0.5')}>
                    {people.slice(0, room).map((p) => (
                      <div key={p.id} className="break-anywhere">
                        {t(PERSON_WORD[p.change])}: {byId.has(p.id) && p.id !== selfId ? nameLink(p.id, p.name) : <span className="text-ink">{p.name}</span>}
                        {canEdit && live && (
                          <IconButton action="undo" size="xs" className="ml-1 pointer-coarse:ml-2 inline-grid size-5 !min-h-0 !min-w-0 rounded-full align-middle text-ink-faint hover:bg-accent hover:text-ink pointer-coarse:size-11 [&_svg]:size-[11px]" aria-label={`${t('Roll back only this person')}: ${p.name}`} title={t('Roll back only this person')} disabled={busy} onClick={() => undoPerson.mutate({ id: r.id, personId: p.id })} />
                        )}
                      </div>
                    ))}
                    {r.details?.slice(0, Math.max(0, room - people.length)).map((d, j) => (
                      // Running text, not columns: a long value wraps word by word under its label.
                      <div key={j} className="flex flex-wrap items-baseline gap-x-2">
                        <div className="min-w-0 break-anywhere">
                          {fieldOnly && selfId ? nameLink(selfId, d.label, j, r) : d.label}
                          {d.prose ? <ProseChange before={d.before ?? ''} after={d.after ?? ''} /> : <>
                            {(d.before || d.after) && ': '}
                            {d.before && <s className="decoration-[color-mix(in_oklab,var(--ink)_35%,transparent)]">{d.before}</s>}
                            {d.before && d.after && <ArrowRight size={11} className="mx-1 inline align-[-1px]" aria-hidden="true" />}
                            {d.after && <span className="text-ink">{d.after}</span>}
                          </>}
                        </div>
                        {!summary && !j && metadata}
                      </div>
                    ))}
                    {lines > LINES + 1 && (
                      <Button type="button" aria-expanded={all} variant="link" className="text-left font-medium" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}>
                        {all ? t('Collapse') : `${t('More')}: ${lines - LINES}`}
                      </Button>
                    )}
                  </div>
                )}
              </div>
              {canEdit && (live || back) && (
                <Menu>
                  <MenuTrigger asChild>
                    <IconButton action="more" size="xs" aria-label={t('More')} title={t('More')} disabled={busy}
                      className="-mr-1 flex-none rounded-full text-ink-soft focus:not-focus-visible:outline-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/row:!opacity-100 group-focus-within/row:!opacity-100 data-[state=open]:!opacity-100 pointer-coarse:size-11 pointer-coarse:-my-2" />
                  </MenuTrigger>
                  <MenuContent>
                    {live && <MenuItem action="undo" title={t('Roll back this change')} data-hint={t('Puts things back as they were before it. The rollback stays in the history too.')} onSelect={() => undo.mutate({ id: r.id, summary: r.summary })}>{t('Roll back this change')}</MenuItem>}
                    {live && me.role === 'owner' && <MenuItem action="restore" title={t('Takes back this change and every change after it. You will be asked first.')} onSelect={() => askRollback(r)}>{t('Roll back to here')}</MenuItem>}
                    {back && <MenuItem action="redo" onSelect={() => undo.mutate({ id: back, redo: true, summary: r.summary })}>{t('Bring this change back')}</MenuItem>}
                  </MenuContent>
                </Menu>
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
  const asked = useQuery({ queryKey: qk.history, queryFn: () => api<HistoryEntry[]>('history') })
  const rows = asked.data ?? []
  return (
    <Panel id="side-history" label={t('History')} onClose={onClose} className="w-[26rem] !bg-[#fffdf8]">
      <PanelHeader title={t('History')} actions={<UndoRedo rows={rows} />} onClose={onClose} />
      {/* The sheet stops above the bottom bars on a phone; the last entries scroll clear of them and fade out at the edge. */}
      <PanelBody className="max-sm:pb-[68px] [mask-image:linear-gradient(to_bottom,#000_calc(100%-28px),transparent)]">{unanswered(asked) ? <NoAnswer query={asked} /> : <HistoryList rows={rows} search />}</PanelBody>
    </Panel>
  )
}

/** A person's own changes, for the card. */
export function PersonHistory({ personId }: { personId: string }) {
  const asked = useQuery({ queryKey: qk.historyOf(personId), queryFn: () => api<HistoryEntry[]>(`persons/${personId}/history`) })
  return <div className="px-3 pb-3">{unanswered(asked) ? <NoAnswer query={asked} className="pt-2" /> : <HistoryList rows={asked.data!} selfId={personId} />}</div>
}
