'use client'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ActionButton } from '@/components/ui/action-button'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { List, ListRow } from '@/components/ui/section'
import { api, useApp, useDates } from '@/lib/client'
import { translate } from '@/lib/i18n'
import type { AccessOverview } from '@/lib/ops/access-overview'
import { qk } from '@/lib/query-keys'
import { keyWords, seesWords } from './access-words'

export type KeyRow = AccessOverview['keys'][number]

/** The lines under a row's name. */
export const Lines = ({ children }: { children: React.ReactNode }) => <span className="flex min-w-0 flex-col gap-0.5">{children}</span>

/** The keys for programs, the same list wherever they are shown: what each sees and does, whether it is trusted with deletions, and taking it back. */
export function KeyList({ rows, calls }: { rows: KeyRow[]; calls?: Record<string, number> }) {
  const { t, lang, confirm } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const [now] = useState(() => Date.now())
  const refresh = () => Promise.all([qk.tokens, qk.access].map((queryKey) => qc.invalidateQueries({ queryKey })))
  if (!rows.length) return <EmptyState title={t('None yet. No program can reach the archive.')} />
  const trust = async (k: KeyRow) => {
    if (!k.trustBulk && !await confirm(translate(lang, 'Trust «{name}» with deletions?', { name: k.name }), t('Trust with deletions'), t('Deleting anything, and changing many people at once, skips review. Imports still wait for a person.'))) return
    await api(`tokens/${k.id}`, { method: 'PATCH', json: { trustBulk: !k.trustBulk } })
    await refresh()
  }
  const revoke = async (k: KeyRow) => {
    if (!await confirm(`${t('Revoke the key')} «${k.name}»?`, t('Revoke'), t('The program with this key loses access at once. It cannot be brought back, but you can make a new one.'))) return
    await api(`tokens/${k.id}`, { method: 'DELETE' })
    await refresh()
  }
  return (
    <List>
      {rows.map((k) => {
        const over = !!k.expiresAt && k.expiresAt < now
        const dates = [
          `${t('created')} ${fmt.moment(k.createdAt)}`,
          k.lastUsedAt ? `${t('used')} ${fmt.moment(k.lastUsedAt)}` : t('not used yet'),
          k.expiresAt ? `${over ? t('expired') : t('valid until')} ${fmt.moment(k.expiresAt)}` : t('no expiry'),
          ...(calls ? [`${t('calls this month')}: ${calls[k.id] ?? 0}`] : []),
        ]
        return <ListRow key={k.id} dim={over} title={k.name} meta={<Lines><span>{seesWords(lang, k.can)}</span><span className="flex flex-wrap items-baseline gap-x-2">{keyWords(lang, k.can)}
          {k.role === 'editor' && !k.review && !over && <Button size="xs" variant="link" tone="accent" className="text-left" aria-label={`${k.trustBulk ? t('Stop trusting with deletions') : t('Trust with deletions')}: ${k.name}`} onClick={() => void trust(k)}>{k.trustBulk ? t('Stop trusting with deletions') : t('Trust with deletions')}</Button>}</span><span className="text-ink-faint">{dates.join(' · ')}</span></Lines>} actions={
          <ActionButton action="revoke" size="sm" variant="danger" title={`${t('Revoke')}: ${k.name}`} data-hint={t('The program with this key loses access at once.')} onClick={() => void revoke(k)}>{t('Revoke')}</ActionButton>
        } />
      })}
    </List>
  )
}
