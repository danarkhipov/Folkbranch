'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { SwitchRow } from '@/components/ui/switch'
import { api, useApp, useDates } from '@/lib/client'
import type { StatsStatus } from '@/lib/stats'
import { qk } from '@/lib/query-keys'

/** The owner's choice about anonymous install counting. Off until chosen; the payload shown is the one the next message holds. */
const statsQuery = { queryKey: qk.stats, queryFn: () => api<StatsStatus>('stats'), staleTime: 60_000 }
// The public demo refuses this route; the banner is how a screen knows it is the demo (see update-notice.tsx).
const inDemo = () => typeof document !== 'undefined' && !!document.querySelector('[data-demo-banner]')
export const useStats = () => useQuery({ ...statsQuery, enabled: !inDemo() })

function Payload({ s }: { s: StatsStatus }) {
  const { t } = useApp()
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-test="stats-payload">
      <p className="text-xs text-ink-soft">{t('This is exactly what the next message holds. Nothing else is sent.')}</p>
      <pre className="max-w-full overflow-x-auto rounded-lg border border-border bg-muted/50 p-2.5 text-xs leading-snug">{JSON.stringify(s.payload, null, 2)}</pre>
      <p className="break-anywhere text-xs text-ink-soft">{t('Sent to')} {s.url}</p>
    </div>
  )
}

function useChoice() {
  const qc = useQueryClient()
  const { notify } = useApp()
  const put = (path: string, init: { method: string; json?: unknown }) => api<StatsStatus>(path, init).then((s) => qc.setQueryData(qk.stats, s)).catch((e) => notify((e as Error).message))
  return {
    set: (on: boolean) => put('stats', { method: 'PUT', json: { on } }),
    dismiss: () => put('stats/dismiss', { method: 'POST' }),
    renew: () => put('stats/new-id', { method: 'POST' }),
  }
}

/** The one-time card on Getting started: shown until the owner chooses or dismisses it. */
export function StatsCard() {
  const { t } = useApp()
  const { data: s } = useStats()
  const { set, dismiss } = useChoice()
  const [show, setShow] = useState(false)
  if (!s || s.blocked || s.choice || s.dismissed) return null
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-white px-3 py-2.5" data-test="stats-card">
      <p className="font-medium">{t('Count this install')}</p>
      <p className="text-ink-soft">{t('Folkbranch can tell its makers that one more copy exists, so they know it is used and where to put the work. It is off until you switch it on. It never sends names, places, photos, stories or anything from your archive, and no address is kept.')}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => set(true)}>{t('Count me')}</Button>
        <Button type="button" size="sm" variant="secondary" onClick={dismiss}>{t('Not now')}</Button>
        <Button type="button" size="sm" variant="ghost" aria-expanded={show} onClick={() => setShow(!show)}>{t('What is sent')}</Button>
      </div>
      {show && <Payload s={s} />}
    </div>
  )
}

/** Settings → General: switch counting on or off at any time, see what is sent, start from a new id. */
export function StatsSettings() {
  const { t } = useApp()
  const fmt = useDates()
  const { data: s } = useStats()
  const { set, renew } = useChoice()
  const [show, setShow] = useState(false)
  if (!s) return null
  const on = s.choice === 'on'
  return (
    <div className="flex min-w-0 flex-col gap-2" data-test="stats-settings">
      <h3 className="font-medium">{t('Count this install')}</h3>
      <p className="text-xs leading-snug text-ink-soft">{t('Folkbranch can tell its makers that one more copy exists, so they know it is used and where to put the work. It is off until you switch it on. It never sends names, places, photos, stories or anything from your archive, and no address is kept.')}</p>
      {s.blocked ? (
        <p role="status" className="text-xs text-ink-soft">{t('Counting is switched off on this server by its settings (FOLKBRANCH_TELEMETRY, DO_NOT_TRACK or the update check), so nothing can be sent.')}</p>
      ) : (
        <>
          <SwitchRow title={t('Count me')} description={on ? t('On. About once a day the server sends the message shown below. Switch it off at any time.') : t('Off. Nothing is sent.')} checked={on} onChange={set} />
          {on && <p className="text-xs text-ink-soft">{s.lastSent ? `${t('Last sent')}: ${fmt.stamp(s.lastSent)}` : t('Not sent yet')}{s.lastResult === 'failed' && ` · ${t('The last try did not get through. That is fine: it tries again tomorrow.')}`}</p>}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" aria-expanded={show} onClick={() => setShow(!show)}>{t('What is sent')}</Button>
        {on && !s.blocked && <Button type="button" size="sm" variant="secondary" onClick={renew}>{t('Make a new id')}</Button>}
        <a className="text-xs underline" href={s.docs} target="_blank" rel="noreferrer">{t('Read what is sent and why')}</a>
      </div>
      {show && <Payload s={s} />}
    </div>
  )
}
