'use client'
import { may } from '@/lib/access/policy'
import { FullBackup } from '../full-backup'
import { ImportDialog } from '../import-dialog'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DatabaseBackup, FileText, Upload } from 'lucide-react'
import { ServerDownload } from '../server-download'
import { ExportButton, ExportProgress, useKeptExportStore } from '@/components/ui/export-progress'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Section, SettingsPage } from '@/components/ui/section'
import { SwitchRow } from '@/components/ui/switch'
import { api, useApp, useDates, useWords } from '@/lib/client'
import { KinshipCase } from './kinship-case'
import { RestoreForm } from './restore-form'
import { Recovery } from './recovery'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'

interface BackupStatus { on: boolean; last: number | null; count: number; bytes: number; keep: number; problem: 'disk' | 'failed' | null; low?: boolean }

/**
 * The banner is how a screen knows it is the public demo, which refuses a copy on the server and a restore (lib/demo-mode.ts).
 * The data settings open only on the client (family-app loads the dialog with dynamic(..., { ssr: false }) and mounts it on demand),
 * so reading the document in a state initializer is safe here, as in components/assistant-panel.tsx.
 */
const inDemo = () => !!document.querySelector('[data-demo-banner]')

/** The server's own daily copies: when the last one was made, and what they are good for. */
function DailyCopies() {
  const { t, lang } = useWords()
  const fmt = useDates()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: qk.backups, queryFn: () => api<BackupStatus>('backups/status') })
  const store = useKeptExportStore('server-copy')
  const [demo] = useState(inDemo)
  if (!data) return null
  const when = data.last ? fmt.stamp(data.last) : null
  const mb = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(data.bytes / 1024 / 1024)
  return (
    <Section title={t('Copies on the server')} description={t('The server copies the database by itself once a day and keeps the latest copies. They guard against mistakes and failed updates. Only a full copy you keep elsewhere guards against a broken disk.')}>
      {!data.on && <p className="text-xs text-ink-soft">{t('Daily copies are turned off in the server settings.')}</p>}
      {data.problem === 'disk' && <Notice>{t('No copy was made: the disk is almost full.')}</Notice>}
      {data.problem === 'failed' && <Notice>{t('The last copy failed. The server log says why.')}</Notice>}
      {data.low && data.problem !== 'disk' && <Notice>{t('The disk is almost full: new photos and copies may soon fail. Free some space.')}</Notice>}
      <p className="text-sm">{when ? `${t('Last copy')}: ${when}, ${mb} ${t('MB')}. ${t('Copies kept')}: ${data.count} ${t('of')} ${data.keep}.` : t('No copies yet. The first comes a few minutes after the start.')}</p>
      {demo && <p className="text-xs leading-snug text-ink-soft">{t('The demo cannot make a copy on the server or restore from a file.')}</p>}
      {!demo && <ExportButton store={store} id="server-copy" variant="secondary" className="self-start" leading={DatabaseBackup} busy={t('Copying…')} onClick={() => void store.run(async () => {
        const after = await api<BackupStatus>('backups/now', { method: 'POST' })
        qc.setQueryData(qk.backups, after)
        if (after.problem) throw new Error(after.problem === 'disk' ? t('No copy was made: the disk is almost full.') : t('The last copy failed. The server log says why.'))
        return { note: t('Copy made on the server') }
      }, { key: 'server-copy', first: { label: t('Copying…') }, cancellable: false })}>{t('Copy now')}</ExportButton>}
      {!demo && <ExportProgress store={store} t={t} lang={lang} />}
    </Section>
  )
}

export function Files({ onText }: { onText: () => void }) {
  const { t, canEdit, me } = useApp()
  const [hide, setHide] = useState(true)
  const [health, setHealth] = useState(false)
  const [gedcomVersion, setGedcomVersion] = useState<'5.5.1' | '7.0'>('5.5.1')
  const [importing, setImporting] = useState(false)
  const [demo] = useState(inDemo)
  const { data: voices } = useQuery({ queryKey: qk.storiesUsage, queryFn: () => api<{ used: number; limit: number }>('stories/usage'), enabled: may(me, 'server.manage') })
  const mb = (n: number) => Math.ceil(n / 1024 / 1024)
  return (
    <SettingsPage>
      {!demo && may(me, 'server.manage') && <FullBackup />}
      <WhereDataLives />
      <Recovery />
      {may(me, 'server.manage') && <DailyCopies />}
      {may(me, 'archive.download') && (
        <Section title={t('Full copy of the archive')} description={t('All people, biographies, photos and history in one file. Keep it like family papers: it holds data of living relatives. Keys to AI services and sign-in methods are not in it: add them again after a restore.')}>
            <ServerDownload id="archive" url="/api/archive" estimate variant="secondary" label={t('Download a full copy')} />
        </Section>
      )}
      {canEdit && (
        <Section title={t('Add people from a file')} description={t('GEDCOM from other programs, an Excel or CSV table, JSON. You will see what changes first. You can also drop a file on the chart.')}>
          <Button variant="secondary" className="self-start" aria-haspopup="dialog" aria-expanded={importing} onClick={() => setImporting(true)}><Upload /> {t('Choose a file')}</Button>
          <ImportDialog open={importing} onOpenChange={setImporting} />
        </Section>
      )}
      <Section title={t('Download the chart')} description={t('GEDCOM opens in other family tree programs. It holds people, links and the text of pages, not photos. With the living hidden, page text is left out.')}>
        {canEdit && <SwitchRow title={t('Hide living relatives')} description={t('They will not be in the file.')} checked={hide} onChange={setHide} />}
        {canEdit && <SwitchRow title={t('Include health information')} checked={health} onChange={setHealth} />}
        <label className="flex w-fit flex-col gap-1 text-xs text-ink-soft">{t('GEDCOM version')}
          <Select aria-label={t('GEDCOM version')} value={gedcomVersion} onChange={(v) => setGedcomVersion(v as '5.5.1' | '7.0')} options={[{ value: '5.5.1', label: '5.5.1' }, { value: '7.0', label: '7.0' }]} />
        </label>
        <ServerDownload id="gedcom" url={`/api/v1/gedcom/export?health=${health ? 'include' : 'omit'}&version=${gedcomVersion}&living=${hide ? 'hide' : 'show'}`} variant="secondary" label={t('Download the .ged file')} />
      </Section>
      <Section title={t('The chart as text')} description={t('The whole chart as plain text: easy to read, copy or add many people at once.')}>
        <Button variant="secondary" className="self-start" data-warm="text" onClick={onText}><FileText /> {t('Open text')}</Button>
      </Section>
      {canEdit && <KinshipCase />}
      {may(me, 'server.manage') && (
        <>
          {voices && (
        <Section title={t('Voice recordings')}>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (voices.used / voices.limit) * 100)}%` }} /></div>
          <p className="text-xs text-ink-soft">{t('Used')} {mb(voices.used)} {t('MB of')} {mb(voices.limit)} {t('MB')}.</p>
        </Section>
          )}
          {demo && <p className="text-xs leading-snug text-ink-soft">{t('The demo cannot make a copy on the server or restore from a file.')}</p>}
          {!demo && <Section danger title={t('Restore from a copy')} description={t('Replaces the whole current archive. We will ask once more first.')}>
            <RestoreForm t={t} warning={t('The current archive will be replaced by this file. The old one stays on the server in the backups folder, but cannot be brought back from the app.')} />
          </Section>}
        </>
      )}
    </SettingsPage>
  )
}

/** Where each kind of data lives, how long, and what happens with time: only what the code does, checked against it. */
function WhereDataLives() {
  const { t, me } = useApp()
  const runs = may(me, 'server.manage'), reviews = may(me, 'draft.review')
  // Whoever does not run the server hears whose it is, and nothing about keys and updates they cannot reach.
  const items: [string, string][] = [
    runs ? ['Archive', 'People, links, biographies, photos, stories and history are kept on your server, in the data folder. They leave it only for the AI service you connected, and only what it reads.']
      : ['Archive', 'People, links, biographies, photos, stories and history are kept on the server of whoever owns this archive. They leave it only for the AI service the owner connected, and only what it reads.'],
    ['History of edits', 'Every edit is kept for good, with who made it: a person, the assistant on their behalf, or a program with a key. An edit can be undone if the same record has not been changed since.'],
    ...(reviews ? [['Programs over MCP', 'They work only with a key. Edits by a key with review wait for you under Review and change nothing until you accept them.'] as [string, string]] : []),
    ['Conversations with the assistant', 'The text of conversations is kept only in this browser, the last 20. Clear the browser or use another device and they are not there. Edits made in a conversation stay in the history.'],
    ...(runs ? [['Settings and keys', 'Kept in the database on the server, keys encrypted. Changes to settings are not in the history: the daily copies keep them. Keys are not in the full archive copy.'],
    ['AI usage', 'Requests, tokens and minutes are counted by month and stay in the database.'],
    ['If the app is not updated', 'The archive keeps working as it is. If a service removes the assistant or speech model, the app picks another tested one by itself (except a model set in the server settings). Changes in face services or sign-in methods may need an update. Services change their terms and prices over time: see their pages. Updating from the app first makes a copy of the database.']] as [string, string][] : []),
  ]
  return (
    <Section title={t('Where everything is kept')}>
      <dl className="flex max-w-[40em] flex-col gap-2 text-xs">
        {items.map(([k, v]) => <div key={k}><dt className="font-medium text-ink">{t(k)}</dt><dd className="text-ink-soft">{t(v)}</dd></div>)}
      </dl>
    </Section>
  )
}
