'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { SwitchRow } from '@/components/ui/switch'
import { api, useDates, useWords } from '@/lib/client'
import type { StatsStatus } from '@/lib/stats'
import { qk } from '@/lib/query-keys'
import { StatsPayloadView } from '../stats-payload'

/** The owner's choice about the daily summary. Off until agreed; the payload shown is the one the next message holds. */
const statsQuery = { queryKey: qk.stats, queryFn: () => api<StatsStatus>('stats'), staleTime: 60_000 }
// The public demo refuses this route; the banner is how a screen knows it is the demo (see update-notice.tsx).
const inDemo = () => typeof document !== 'undefined' && !!document.querySelector('[data-demo-banner]')
export const useStats = () => useQuery({ ...statsQuery, enabled: !inDemo() })

function useChoice() {
  const qc = useQueryClient()
  const { notify } = useWords()
  const put = (path: string, init: { method: string; json?: unknown }) => api<StatsStatus>(path, init).then((s) => qc.setQueryData(qk.stats, s)).catch((e) => notify((e as Error).message))
  return {
    set: (on: boolean) => put('stats', { method: 'PUT', json: { on } }),
    renew: () => put('stats/new-id', { method: 'POST' }),
  }
}

/** Settings → General: switch the summary on or off at any time, see what is sent, start from a new id. */
export function StatsSettings() {
  const { t, lang } = useWords()
  const fmt = useDates()
  const { data: s } = useStats()
  const { set, renew } = useChoice()
  const [show, setShow] = useState(false)
  if (!s) return null
  const on = s.choice === 'on' && !s.extended
  return (
    <div className="flex min-w-0 flex-col gap-2" data-test="stats-settings">
      <h3 className="font-medium">{t('Help make Folkbranch better')}</h3>
      <p className="text-xs leading-snug text-ink-soft">{t('We want to know which features people use, and what is not needed or does not work. If you agree, the app sends a short summary once a day on its own. You will not notice it.')} {t('Names, photos, documents, stories and everything else in your tree are never sent.')}</p>
      {s.blocked ? (
        <p role="status" className="text-xs text-ink-soft">{t('Counting is switched off on this server by its settings (FOLKBRANCH_TELEMETRY, DO_NOT_TRACK or the update check), so nothing can be sent.')}</p>
      ) : (
        <>
          {s.extended && <p className="text-xs">{t('We added a few fields to the summary, so we are asking once more.')}</p>}
          <SwitchRow title={t('Send a short summary once a day')} description={on ? t('On. About once a day the server sends the message shown below. Switch it off at any time.') : t('Off. Nothing is sent.')} checked={on} onChange={set} />
          {on && <p className="text-xs text-ink-soft">{s.lastSent ? `${t('Last sent')}: ${fmt.stamp(s.lastSent)}` : t('Not sent yet')}{s.lastResult === 'failed' && ` · ${t('The last try did not get through. That is fine: it tries again tomorrow.')}`}</p>}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" aria-expanded={show} onClick={() => setShow(!show)}>{t('See what is sent')}</Button>
        {on && !s.blocked && <Button type="button" size="sm" variant="secondary" onClick={renew}>{t('Make a new id')}</Button>}
      </div>
      {show && (
        <div className="flex max-h-96 min-w-0 flex-col gap-1.5" data-test="stats-payload">
          <p className="text-xs text-ink-soft">{t('This is what would be sent today. Nothing else is sent.')}</p>
          <StatsPayloadView lang={lang} payload={s.payload} url={s.url} docs={s.docs} />
        </div>
      )}
    </div>
  )
}
