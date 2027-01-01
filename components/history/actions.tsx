import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { may } from '@/lib/access/policy'
import { api, refreshAfter, undoFailure, useApp, useDates, useWrite } from '@/lib/client'
import type { HistoryEntry } from '@/lib/types'
import { ActionButton } from '@/components/ui/action-button'
import { ConfirmDialog } from '@/components/ui/alert-dialog'
import { IconButton } from '@/components/ui/icon-button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'

type PersonChange = NonNullable<HistoryEntry['people']>[number]
type Request = { entry: HistoryEntry } & (
  | { kind: 'undo' | 'rollback' }
  | { kind: 'redo'; back: string }
  | { kind: 'person'; person: PersonChange }
)

export function HistoryActions({ entry, back, busy, ask, archive }: {
  entry: HistoryEntry; back?: string; busy: boolean; archive: boolean; ask: (action: Request) => void
}) {
  const { me, t } = useApp()
  const label = back ? t('Bring this change back') : t('Roll back this change')
  return (
    <div className="ms-auto flex items-center">
      {back
        ? <ActionButton action="redo" variant="ghost" size="xs" title={label} aria-label={label} disabled={busy}
            onClick={() => ask({ entry, kind: 'redo', back })}>{t('Restore')}</ActionButton>
        : <ActionButton action="undo" variant="ghost" size="xs" title={label} aria-label={label} disabled={busy}
            data-hint={t('Puts things back as they were before it. The rollback stays in the history too.')}
            onClick={() => ask({ entry, kind: 'undo' })}>{t('Undo')}</ActionButton>}
      {archive && !back && may(me, 'history.rollback') && (
        <Menu>
          <MenuTrigger asChild><IconButton action="more" size="xs" aria-label={t('More')} disabled={busy} /></MenuTrigger>
          <MenuContent anchored>
            <MenuItem action="restore" title={t('Takes back this change and every change after it. You will be asked first.')}
              onSelect={() => ask({ entry, kind: 'rollback' })}>{t('Roll back to here')}</MenuItem>
          </MenuContent>
        </Menu>
      )}
    </div>
  )
}

/** Keep the preview tied to the selected row, even if the live list refreshes behind it. */
export function useHistoryActions(rows: HistoryEntry[]) {
  const { t, undoEntry, notify } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const [request, ask] = useState<Request | null>(null)
  const change = useWrite(async (action: Request) => {
    const { id, summary } = action.entry
    switch (action.kind) {
      case 'undo': await undoEntry(id, { summary }); return
      case 'redo': await undoEntry(action.back, { redo: true, summary }); return
      case 'person': await api(`history/${id}/undo-person`, { json: { personId: action.person.id } }); break
      case 'rollback': await api(`history/${id}/rollback`, { json: {} }); break
    }
    await refreshAfter(qc)
  }, [], (e) => notify(undoFailure(e, t)))
  const busy = change.isPending
  if (!request) return { ask, busy }
  const { entry, kind } = request
  const person = request.kind === 'person' ? request.person : null
  const title = person ? t('Undo this change for {name} only?').replace('{name}', () => person.name)
    : kind === 'rollback' ? t('Return the archive to how it was before this change?')
    : kind === 'redo' ? t('Bring this change back?') : t('Undo this change?')
  const removing = person ? person.change === 'added' : entry.kind === 'person-added' || entry.people?.some((p) => p.change === 'added')
  const impact = () => {
    if (kind === 'rollback') {
      const at = rows.findIndex((r) => r.id === entry.id)
      const count = rows.slice(0, at + 1).filter((r) => !r.undoneAt && !r.undoOf).length
      return <>{t('Changes to roll back: {n}').replace('{n}', String(count))} {t('Every later change in the archive is rolled back too, not only this person\'s.')}</>
    }
    if (kind === 'redo') return t('Bring this change back')
    if (removing) return t('Added cards will be deleted along with their links, pages and later edits.')
    if (!person && entry.addsPages) return t('Added pages will be deleted, including later edits.')
    return t('Puts things back as they were before it. The rollback stays in the history too.')
  }
  const confirmation = (
    <ConfirmDialog open title={<span className="break-anywhere">{title}</span>}
      action={kind === 'redo' ? t('Restore') : t('Roll back')} cancel={kind === 'undo' || kind === 'person' ? t('Keep it') : t('Cancel')}
      note={<>
        <span className="block break-anywhere">{[entry.actorName, fmt.stamp(entry.at)].filter(Boolean).join(' · ')}</span>
        <span className="my-2 block max-h-[35dvh] overflow-auto break-anywhere text-ink">
          <strong>{entry.summary}</strong>
          {!person && entry.details?.map((d, i) => {
            const [gone, restored] = kind === 'redo' ? [d.before, d.after] : [d.after, d.before]
            return <span key={i} className="block whitespace-pre-wrap">
              {d.label}
              {gone && <del className="block text-ink-soft">{gone}</del>}
              {restored && <ins className="block underline-offset-2">{restored}</ins>}
            </span>
          })}
        </span>
        {impact()}
      </>}
      onAnswer={(yes) => { ask(null); if (yes) change.mutate(request) }} />
  )
  return { ask, busy, confirmation }
}
