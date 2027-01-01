'use client'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link2 } from 'lucide-react'
import { ServerDownload } from '../server-download'
import { formatBytes } from '@/components/ui/export-progress'
import { Button } from '@/components/ui/button'
import { CopyField } from '@/components/ui/copy'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { List, ListRow, Section, FieldGrid } from '@/components/ui/section'
import { Select } from '@/components/ui/select'
import { api, useApp, useDates, useLinkOrigin, useT, useWords } from '@/lib/client'
import { useViews } from '@/components/chart-scope'
import { seesWords } from './access-words'
import { Lines } from './key-list'
import { OpenForm } from './open-form'
import type { AccessOverview } from '@/lib/ops/access-overview'
import { EmptyState } from '@/components/ui/empty-state'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'

/** One file to send to relatives: it opens anywhere, with no server, so a home install can share too. */
export function FamilyFile() {
  const { t, lang } = useWords()
  const counts = (headers: Headers) => {
    const stats = JSON.parse(headers.get('X-Family-File') ?? '{}') as { people: number; hidden: number; photos: number; photosLeftOut?: number; bytes: number }
    return `${t('People_count')}: ${stats.people}. ${t('Living hidden')}: ${stats.hidden}. ${t('Photos_count')}: ${stats.photos}${stats.photosLeftOut ? `, ${t('did not fit')}: ${stats.photosLeftOut}` : ''}. ${formatBytes(stats.bytes, lang, t)}.`
  }
  return (
    <Section title={t('A file for relatives')} description={t('One file with the chart, cards and photos. Send it in a messenger: relatives open it with no internet and no account. Living relatives are hidden, but biographies and photo captions go in as written, so check them for the names of the living.')}>
      <ServerDownload id="family-file" url="/api/family-file" describe={counts} label={t('Download the file for relatives')} />
    </Section>
  )
}

/** Viewing without an account, for a relative who will never sign up: the links that are open, and making one. */
export function ViewLinks({ links }: { links: AccessOverview['links'] }) {
  const { t, lang, confirm: ask } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: qk.access })
  const close = async (l: { id: string; name: string }) => {
    if (!await ask(t('Close the link: {name}?').replace('{name}', () => l.name), t('Close the link'), t('Whoever has it can no longer open the archive, also where it is open now.'))) return
    await api(`shares/${l.id}`, { method: 'DELETE' })
    await refresh()
  }
  return (
    <Section title={t('Links for viewing')} description={t('For those who need no account: view only, no sign-up. Living relatives are hidden, as for a reader.')}>
      {!links.length && <EmptyState title={t('No link is open: nobody looks at the family without an account.')} />}
      <List>
        {links.map((l) => <ListRow key={l.id} title={l.name} meta={<Lines>
          <span>{l.viewId && !l.viewName ? t('Shows nothing: the saved view it opened was deleted') : `${l.viewName ?? t('The whole family')} · ${seesWords(lang, l.can)}`}</span>
          <span className="text-ink-faint">{[l.expiresAt ? t('before {date}').replace('{date}', () => fmt.moment(l.expiresAt!)) : t('Until I close it'), l.hasPassword && t('with a password'), `${t('opened')}: ${l.opens}`].filter(Boolean).join(' · ')}</span>
        </Lines>} actions={<ActionButton action="revoke" size="sm" variant="danger" title={`${t('Close the link')}: ${l.name}`} onClick={() => void close(l)}>{t('Close the link')}</ActionButton>} />)}
      </List>
      <OpenForm label={t('Make a link for viewing')} icon={Link2}><LinkForm onMade={refresh} /></OpenForm>
    </Section>
  )
}

function LinkForm({ onMade }: { onMade: () => void }) {
  const t = useT()
  const { data: views = [] } = useViews()
  const named = views.filter((v) => v.id !== 'main')
  const [name, setName] = useState('')
  const [viewId, setViewId] = useState('')
  const [days, setDays] = useState('30')
  const [password, setPassword] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const origin = useLinkOrigin()
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault()
      setError('')
      try {
        const { token } = await api<{ token: string }>('shares', { json: { name: name.trim(), viewId: viewId || null, expiresInDays: days ? Number(days) : null, ...(password ? { password } : {}) } })
        setLink(`${origin}/share/${token}`)
        // Every choice starts over: the next link is not quietly the same branch for the same time as this one.
        setName('')
        setViewId('')
        setDays('30')
        setPassword('')
        onMade()
      } catch (x) {
        setError(String((x as Error).message ?? x))
      }
    }}>
      <FieldGrid>
        <Field label={t('Who it is for')}><Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('What the link shows')}><Select aria-label={t('What the link shows')} value={viewId} onChange={setViewId} options={[{ value: '', label: t('The whole family') }, ...named.map((v) => ({ value: v.id, label: v.name }))]} /></Field>
        <Field label={t('Lasts')}><Select aria-label={t('Lasts')} value={days} onChange={setDays} options={[{ value: '7', label: t('7 days') }, { value: '30', label: t('30 days') }, { value: '90', label: t('90 days') }, { value: '', label: t('Until I close it') }]} /></Field>
        <Field label={t('Password (optional)')}><Input type="password" autoComplete="new-password" minLength={4} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      </FieldGrid>
      {error && <Notice>{error}</Notice>}
      <Button className="self-start" disabled={!name.trim()}><Link2 /> {t('Create a link')}</Button>
      {link && <CopyField label={t('Send this link to the person')} value={link} primary />}
    </form>
  )
}
