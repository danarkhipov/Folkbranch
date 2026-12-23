'use client'
import { IconButton } from '@/components/ui/icon-button'
import { Panel, PanelHeader } from '@/components/ui/panel'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check } from 'lucide-react'
import { api, useApp, useProposals } from '@/lib/client'
import { GapsList, SameList } from './check-lists'
import { FaceReview } from './face-review'
import { Segmented } from './person-fields'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

/** Everything that waits for a person: suggested edits, unfinished cards, and cards that may be one person. */
export function ReviewPanel({ onClose }: { onClose: () => void }) {
  const { t } = useApp()
  const qc = useQueryClient()
  const asked = useProposals(true)
  const drafts = asked.data ?? []
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picked, setView] = useState<'edits' | 'gaps' | 'same' | 'faces' | null>(null)
  // Which tab is in front is settled by the first answer; until then the drafts' own, which says it is loading.
  const [first, setFirst] = useState<'edits' | 'gaps' | null>(null)
  if (first === null && !unanswered(asked)) setFirst(drafts.length ? 'edits' : 'gaps')
  const view = picked ?? first ?? 'edits'
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    await fn().catch((e) => setError(String(e.message ?? e)))
    await qc.invalidateQueries()
    setBusy(false)
  }
  return (
    <Panel id="side-review" label={t('Review')} onClose={onClose} className="w-96">
      <PanelHeader title={t('Review')} onClose={onClose} />
      <div className="px-3 pb-2"><Segmented scroll label={t('What to show')} value={view} onChange={setView} options={[['edits', `${t('Edits')}${drafts.length ? ` ${drafts.length}` : ''}`], ['gaps', t('To fill in')], ['same', t('Similar')], ['faces', t('Faces')]]} /></div>
      {view === 'gaps' && <GapsList />}
      {view === 'same' && <SameList />}
      {view === 'faces' && <FaceReview />}
      <div hidden={view !== 'edits'} className="flex-1 overflow-auto px-3 pb-3 flex flex-col gap-4">
        {unanswered(asked) ? <NoAnswer query={asked} /> : !drafts.length && <EmptyState title={t('Nothing to review')} />}
        {drafts.map((d) => (
          <section key={d.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between text-xs text-ink-soft"><b className="font-medium text-ink">{d.authorName}</b><span>{t('Changes')}: {d.ops.length}</span></div>
            {d.error && <p className="text-xs text-destructive flex gap-1"><AlertTriangle size={13} className="flex-none mt-px" /> {d.error}</p>}
            <div className="flex flex-col rounded-lg border border-border divide-y divide-border max-h-[calc(var(--app-h)*.5)] overflow-auto bg-white/60">
              {d.ops.map((o, i) => (
                <div key={i} className="group flex gap-2 px-2 py-1.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="leading-snug break-words">{o.text}</div>
                    {o.details?.map((line, j) => <div key={j} className="text-xs text-ink-soft break-words whitespace-pre-wrap">{line}</div>)}
                    {o.audio && <audio controls preload="none" className="mt-1 h-8 w-full" src={`/api/v1/proposals/${d.id}/ops/${i}/audio`} />}
                  </div>
                  <IconButton action="remove" size="xs" tone="danger" reveal disabled={busy} className="flex-none self-start" aria-label={t('Remove this edit')} onClick={() => act(() => api(`proposals/${d.id}/ops/${i}`, { method: 'DELETE' }))} />
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <Button variant="primary" disabled={busy} onClick={() => act(() => api(`proposals/${d.id}/accept`, { json: {} }))}><Check size={14} /> {t('Accept')}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => act(() => api(`proposals/${d.id}/reject`, { json: {} }))}>{t('Reject')}</Button>
            </div>
          </section>
        ))}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </Panel>
  )
}
