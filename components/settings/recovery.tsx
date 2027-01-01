'use client'
// What this device holds that the server does not have: changes still waiting to be sent, and what was kept aside (a change
// the person discarded, a record that could not be read back, a page's own copy that could not be merged). Nothing here is
// ever dropped by itself: the person can export it all as a file, send the waiting changes again, or remove what they no
// longer want.
import { useEffect, useState } from 'react'
import { Download, FilePlus2, RotateCw } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Section } from '@/components/ui/section'
import { api, useApp, useDates } from '@/lib/client'
import { pageFromKept } from '@/lib/sync/kept-page'
import { sync } from '@/lib/sync'
import { isMutation } from '@/lib/sync/engine'
import { useSyncStatus } from '@/lib/sync/react'
import { useDescribeChange } from '../sync-status'
import { IconButton } from '@/components/ui/icon-button'
import { qk } from '@/lib/query-keys'
import { saveBlob } from '@/lib/util/download'
import { Notice } from '@/components/ui/notice'

type Kept = { key: string; value: { reason: string; value: unknown; at: number } }

const pagePart = (k: Kept) => (k.value?.reason === 'page' ? pageFromKept(k.value.value) : null)

export function Recovery() {
  const { t, canEdit } = useApp()
  const fmt = useDates()
  const status = useSyncStatus()
  const describe = useDescribeChange()
  const qc = useQueryClient()
  const [failed, setFailed] = useState<string | null>(null)
  const [kept, setKept] = useState<Kept[] | null>(null)
  const reload = () => { void sync.recovery().then((list) => setKept(list as Kept[])) }
  // Read again whenever what waits changes (a change discarded goes to the kept list).
  useEffect(reload, [status.pending, status.held])
  if (!canEdit) return null
  const waiting = [...sync.pending(), ...sync.held()].sort((a, b) => a.at - b.at)
  const reason = (r: string) => ({ field: t('What you typed'), discarded: t('Discarded by you'), unreadable: t('Could not be read back'), page: t('A page’s copy from this device'), unmigratable: t('Could not be carried over to the new version'), restored: t('Not saved before the archive was restored') } as Record<string, string>)[r] ?? r
  const exportAll = async () => {
    saveBlob(JSON.stringify(await sync.exportAll(), null, 2), `folkbranch-unsaved-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json', revokeMs: 10_000 })
  }
  return (
    <Section title={t('Recovery')} description={t('Changes on this device that the server does not have yet, and what was kept aside. Nothing here is removed unless you remove it.')}>
      <div data-recovery="" className="flex min-w-0 flex-col gap-3">
        {!waiting.length && !kept?.length && <p className="text-sm text-ink-soft">{t('Nothing waiting: every change is saved.')}</p>}
        {waiting.length > 0 && (
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-medium">{t('Waiting to be saved')}: {waiting.length}</p>
            <ul className="flex flex-col gap-1">
              {waiting.map((m) => (
                <li key={m.id} className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm" data-waiting-change={m.id}>
                  <span className="min-w-0 break-anywhere">{describe(m)}</span>
                  <span className="text-xs text-ink-soft">{fmt.stamp(m.at)}{m.held ? ` · ${m.held.reason || t('The server refused this change.')}` : ''}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!!kept?.length && (
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm font-medium">{t('Kept aside')}: {kept.length}</p>
            <ul className="flex flex-col gap-1">
              {kept.map((k) => (
                <li key={k.key} className="flex min-w-0 items-center gap-2 text-sm" data-kept={k.key}>
                  <span className="min-w-0 flex-1 break-anywhere">
                    {reason(k.value?.reason)}{k.value?.at ? ` · ${fmt.stamp(k.value.at)}` : ''}
                    {isMutation(k.value.value) && <span className="block text-xs text-ink-soft">{describe(k.value.value)}</span>}
                    {k.value?.reason === 'field' && <span className="block select-text whitespace-pre-wrap text-xs text-ink-soft">{String((k.value.value as { label: string }).label)} · {String((k.value.value as { text: string }).text)}</span>}
                    {pagePart(k) && <span className="block text-xs text-ink-soft">{[pagePart(k)!.title, pagePart(k)!.preview].filter(Boolean).join(': ')}</span>}
                  </span>
                  {pagePart(k)?.personId && (
                    <Button size="xs" variant="secondary" leading={FilePlus2} onClick={async () => {
                      setFailed(null)
                      try {
                        const p = pagePart(k)!
                        await api('pages', { json: { personId: p.personId, title: p.newTitle(t('copy from this device')), content: p.blocks } })
                        await sync.clearRecovery(k.key)
                        await qc.invalidateQueries({ queryKey: qk.pages })
                        reload()
                      } catch (e) { setFailed((e as Error).message) }
                    }}>{t('Restore as a new page')}</Button>
                  )}
                  <IconButton action="delete" size="xs" aria-label={t('Remove')} onClick={async () => { await sync.clearRecovery(k.key); reload() }} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {failed && <Notice size="sm">{failed}</Notice>}
        {(waiting.some(m => m.entity === 'contact') || kept?.some(k => (k.value?.value as { entity?: string } | undefined)?.entity === 'contact')) &&
          <p className="text-xs text-ink-soft">{t('How to reach')} · {t('Editors only. Never in files, exports or the assistant\'s answers.')}</p>}
        <span className="flex flex-wrap gap-2">
          <Button variant="secondary" leading={Download} disabled={!waiting.length && !kept?.length} onClick={() => void exportAll()}>{t('Export as a file')}</Button>
          {waiting.length > 0 && <Button variant="secondary" leading={RotateCw} onClick={() => sync.retry()}>{t('Retry now')}</Button>}
        </span>
      </div>
    </Section>
  )
}
