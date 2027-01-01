'use client'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyButton, CopyField } from '@/components/ui/copy'
import { Disclosure } from '@/components/ui/section'
import { api, useApp } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'

export interface UpdateInfo {
  current: string
  latest: string | null
  url?: string
  newer: boolean
  how: { kind: string; button: boolean; intro?: string; command?: string; steps?: string; back?: { text: string; command?: string; note?: string } } | null
  updating?: boolean
}

// The public demo refuses this route (403), so it is not asked there. The banner is how a screen knows it is the demo: DemoShell renders it
// on the server around the whole app, so it is already in the page on the first client render, and where there is no document (server render) nothing is asked either way.
// The check only switches the fetch: it changes no markup, so there is no hydration difference between server and client.
const inDemo = () => typeof document !== 'undefined' && !!document.querySelector('[data-demo-banner]')

/** The options of the update query; the hook and the test share them. */
export const updateQuery = (enabled = true) => ({ queryKey: qk.update, queryFn: () => api<UpdateInfo>('update'), staleTime: 3_600_000, enabled: enabled && !inDemo() })

export const useUpdate = (enabled = true) => useQuery(updateQuery(enabled))

const MINUTES = 10

/**
 * What one answer of a restarting server means. Any version other than the one the update started from is success: the
 * installer takes the newest build, which can be newer than the one announced. No answer is the server still away.
 */
export function updateOutcome(now: Pick<UpdateInfo, 'current' | 'updating'> | null, from: string) {
  if (!now) return 'wait'
  if (now.current !== from) return 'done'
  // The installer ended and the server still runs the old version: it stopped before touching anything.
  return now.updating ? 'wait' : 'failed'
}

/** A new release: what is in it, and the one step that updates this install, or a button where it can update itself. */
export function UpdateNotice() {
  const { t, confirm, notify } = useApp()
  const { data } = useUpdate()
  const [phase, setPhase] = useState<'idle' | 'starting' | 'running' | 'failed' | 'stuck'>('idle')
  const [backup, setBackup] = useState('')
  const [from, setFrom] = useState('')

  // While the installer swaps the program the server is away; the page comes back by itself on the new version.
  useEffect(() => {
    if (phase !== 'running') return
    let until = Date.now() + MINUTES * 60_000
    const timer = setInterval(async () => {
      if (Date.now() > until) { setPhase('stuck'); return }
      const now = await fetch('/api/v1/update', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      const outcome = updateOutcome(now, from)
      if (outcome === 'done') location.reload()
      else if (outcome === 'failed') setPhase('failed')
      // While the installer is still downloading, the time does not count: only a server that stays away does.
      else if (now) until = Date.now() + MINUTES * 60_000
    }, 3000)
    return () => clearInterval(timer)
  }, [phase, from])

  if (!data?.newer || !data.latest) return null
  const start = async () => {
    if (!await confirm(t('Before the update the server saves a copy of the database and checks it. The app will be away for about a minute; the data stays where it is.'), t('Update'))) return
    setPhase('starting')
    setFrom(data.current)
    try {
      const r = await api<{ backup: string }>('update', { method: 'POST' })
      setBackup(r.backup)
      setPhase('running')
    } catch (e) {
      setPhase('idle')
      notify((e as Error).message)
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-white px-3 py-2.5">
      <p className="font-medium">{t('Version released:')} {data.latest} <span className="font-normal text-ink-soft">({t('you have')} {data.current})</span></p>
      {data.url && <a href={data.url} target="_blank" rel="noreferrer" className="self-start underline">{t('What\'s new in this version')}</a>}
      {phase === 'running' && <p role="status" className="text-ink-soft">{t('Updating. A copy of the database is saved')}: <span className="break-anywhere">{backup}</span>. {t('The page reloads by itself once the new version is running.')}</p>}
      {phase === 'failed' && <Notice size="inherit">{t('The update did not work, and nothing changed: the previous version is running and the data is in place. What happened is in logs/update.log in the install folder.')}</Notice>}
      {phase === 'stuck' && <Notice size="inherit">{t('The new version did not start within 10 minutes. The data is in place. What happened is in logs/update.log in the install folder, and the previous version is next to it in app.old.')}</Notice>}
      {data.how?.button && (phase === 'idle' || phase === 'starting' || phase === 'failed') && (
        <Button type="button" className="self-start" disabled={phase === 'starting'} onClick={start}><Download /> {t('Update now')}</Button>
      )}
      {data.how && !data.how.button && data.how.command && (
        <div className="flex flex-col gap-1.5">
          <p className="text-ink-soft">{data.how.intro ?? t('To update, run this on the server where the archive is installed:')}</p>
          <code className="rounded bg-muted px-2 py-1 text-xs break-anywhere">{data.how.command}</code>
          <div><CopyButton value={data.how.command} /></div>
        </div>
      )}
      {data.how && !data.how.button && data.how.steps && <p className="whitespace-pre-line text-ink-soft">{data.how.steps}</p>}
      {/* Read it before updating: once a new version has not started, the app cannot show this. An open page keeps it on screen. */}
      {data.how?.back && (
        <Disclosure title={t('If the new version does not start')} open={phase === 'running' || phase === 'stuck' ? true : undefined}>
          <div className="flex flex-col gap-1.5 pt-1.5 text-ink-soft">
            <p>{data.how.back.text}</p>
            {data.how.back.command && <CopyField value={data.how.back.command} multiline />}
            {data.how.back.note && <p>{data.how.back.note}</p>}
          </div>
        </Disclosure>
      )}
    </div>
  )
}
