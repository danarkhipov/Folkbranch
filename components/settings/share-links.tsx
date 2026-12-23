'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link2 } from 'lucide-react'
import { ServerDownload } from '../server-download'
import { formatBytes } from '@/components/ui/export-progress'
import { Button } from '@/components/ui/button'
import { CopyField } from '@/components/ui/copy'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { List, ListRow, Section } from '@/components/ui/section'
import { Select } from '@/components/ui/select'
import { api, useApp, useDates, useLinkOrigin } from '@/lib/client'
import { useViews } from '@/components/chart-scope'
import { StoryRequests } from './story-requests'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

interface Share { id: string; name: string; viewId: string | null; hasPassword: boolean; expiresAt: number | null; opens: number }

/** One file to send to relatives: it opens anywhere, with no server, so a home install can share too. */
function FamilyFile() {
  const { t, lang } = useApp()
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

/** Viewing without an account: for a relative who will never sign up. */
export function ShareLinks() {
  const { t, confirm: ask } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const asked = useQuery({ queryKey: qk.shares, queryFn: () => api<Share[]>('shares') })
  const links = asked.data ?? []
  const { data: views = [] } = useViews()
  const named = views.filter((v) => v.id !== 'main')
  const [name, setName] = useState('')
  const [viewId, setViewId] = useState('')
  const [days, setDays] = useState('30')
  const [password, setPassword] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const origin = useLinkOrigin()
  const refresh = () => qc.invalidateQueries({ queryKey: qk.shares })
  const date = { format: fmt.moment }
  return (
    <div className="flex min-w-0 flex-col gap-7 text-sm">
      <FamilyFile />
      <StoryRequests />
      <Section title={t('Link for viewing')} description={t('For those who need no account: view only, no sign-up. Living relatives are hidden, as for a reader.')}>
        <form className="flex flex-col gap-3" onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          try {
            const { token } = await api<{ token: string }>('shares', { json: { name: name.trim(), viewId: viewId || null, expiresInDays: days ? Number(days) : null, ...(password ? { password } : {}) } })
            setLink(`${origin}/share/${token}`)
            setName('')
            setPassword('')
            refresh()
          } catch (x) {
            setError(String((x as Error).message ?? x))
          }
        }}>
          <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
            <Field label={t('Who it is for')}><Input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label={t('What the link shows')}><Select aria-label={t('What the link shows')} value={viewId} onChange={setViewId} options={[{ value: '', label: t('The whole family') }, ...named.map((v) => ({ value: v.id, label: v.name }))]} /></Field>
            <Field label={t('Lasts')}><Select aria-label={t('Lasts')} value={days} onChange={setDays} options={[{ value: '7', label: t('7 days') }, { value: '30', label: t('30 days') }, { value: '90', label: t('90 days') }, { value: '', label: t('Until I close it') }]} /></Field>
            <Field label={t('Password (optional)')}><Input type="text" autoComplete="off" minLength={4} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </div>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <Button className="self-start" disabled={!name.trim()}><Link2 /> {t('Create a link')}</Button>
          {link && <CopyField label={t('Send this link to the person')} value={link} primary />}
        </form>
      </Section>
      <Section title={t('Open links')}>
        {unanswered(asked) ? <NoAnswer query={asked} /> : !links.length && <p className="text-xs text-ink-soft">{t('None yet.')}</p>}
        <List>
          {links.map((l) => <ListRow key={l.id} title={l.name} meta={[l.viewId ? (named.find((v) => v.id === l.viewId)?.name ?? '') : t('The whole family'), l.hasPassword && t('with a password'), l.expiresAt ? t('before {date}').replace('{date}', date.format(l.expiresAt)) : t('Until I close it'), `${t('opened')}: ${l.opens}`].filter(Boolean).join(' · ')} actions={<ActionButton action="revoke" size="sm" variant="danger" onClick={async () => { if (await ask(t('Close the link: {name}?').replace('{name}', () => l.name), t('Close the link'))) { await api(`shares/${l.id}`, { method: 'DELETE' }); refresh() } }}>{t('Close the link')}</ActionButton>} />)}
        </List>
      </Section>
    </div>
  )
}
