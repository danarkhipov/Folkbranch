'use client'
import { type ReactNode, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CopyField } from '@/components/ui/copy'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Section, Disclosure, FieldGrid, SettingsPage } from '@/components/ui/section'
import { Select } from '@/components/ui/select'
import { SwitchRow } from '@/components/ui/switch'
import { api, useT } from '@/lib/client'
import { Brand, type BrandName } from '../brand-icons'
import { Segmented } from '@/components/ui/segmented'
import { KeyList, type KeyRow } from './key-list'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

type Client = 'claude' | 'codex' | 'cursor' | 'windsurf' | 'json' | 'prompt'

const CLIENTS: [Client, string, BrandName | null][] = [['claude', 'Claude Code', 'claudecode'], ['codex', 'Codex', 'codex'], ['cursor', 'Cursor', 'cursor'], ['windsurf', 'Windsurf', 'windsurf'], ['json', 'Another program', 'mcp'], ['prompt', 'Agent brief', null]]
/** Where each program keeps its connections, for the ones with no command for it. */
const FILES: Partial<Record<Client, string>> = { cursor: '~/.cursor/mcp.json', windsurf: '~/.codeium/windsurf/mcp_config.json' }

/**
 * The banner is how a screen knows it is the public demo, which refuses to make a key (lib/demo-mode.ts).
 * The key list is reached only through the settings dialog (family-app loads it with dynamic(..., { ssr: false }) and mounts it on demand),
 * directly or inside the setup guide, so the state initializer below never runs on the server and there is no server/client pair to differ.
 */
const inDemo = () => typeof document !== 'undefined' && !!document.querySelector('[data-demo-banner]')

export function NewKey({ children }: { children?: (form: ReactNode) => ReactNode }) {
  const t = useT()
  const [demo] = useState(inDemo)
  if (demo) return <p className="text-xs leading-snug text-ink-soft">{t('The demo does not make keys: install your own copy to connect a program.')}</p>
  return children
    ? children(<KeyForm />)
    : <Section title={t('New key')}><KeyForm /></Section>
}

function KeyForm() {
  const t = useT()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [role, setRole] = useState<'reader' | 'editor'>('reader')
  const [review, setReview] = useState(true)
  const [trustBulk, setTrustBulk] = useState(false)
  const [days, setDays] = useState('90')
  const [made, setMade] = useState('')
  const refresh = () => Promise.all([qk.tokens, qk.access].map((queryKey) => qc.invalidateQueries({ queryKey })))
  const origin = typeof location === 'undefined' ? '' : location.origin
  const [client, setClient] = useState<Client>('claude')
  const snippet = client === 'claude'
    ? `claude mcp add --transport http folkbranch ${origin}/api/mcp --header "Authorization: Bearer ${made}"`
    : client === 'codex'
      ? `export FOLKBRANCH_TOKEN=${made}\ncodex mcp add folkbranch --url ${origin}/api/mcp --bearer-token-env-var FOLKBRANCH_TOKEN`
    : client !== 'prompt'
      ? JSON.stringify({ mcpServers: { folkbranch: { type: 'http', url: `${origin}/api/mcp`, headers: { Authorization: `Bearer ${made}` } } } }, null, 2)
      : t('Connect to the family archive over MCP. Call get_overview first, then find_gaps. Before creating anyone, look them up with search_people. Record every value you find with add_version, with its source and reliability, rather than overwriting fields.')
  return (
    <>
      <p className="text-xs leading-snug text-ink-soft">{t('A key is shown once. Give each program its own, so you can revoke one without touching the rest.')}</p>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault()
        if (!name.trim()) return
        const r = await api<{ token: string }>('tokens', { json: { name: name.trim(), role, review, trustBulk: role === 'editor' && !review && trustBulk, expiresInDays: days ? Number(days) : null } })
        setMade(r.token)
        setName('')
        setRole('reader')
        setReview(true)
        setTrustBulk(false)
        setDays('90')
        refresh()
      }}>
        <Field label={t('Key name')}><Input placeholder="Claude Code" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <FieldGrid>
          <Field label={t('What they can do')}><Select aria-label={t('What they can do')} value={role} onChange={(v) => setRole(v as 'reader' | 'editor')} options={[{ value: 'reader', label: t('Read only') }, { value: 'editor', label: t('Read and edit') }]} /></Field>
          <Field label={t('Valid for')}><Select aria-label={t('Valid for')} value={days} onChange={setDays} options={[{ value: '1', label: t('one day') }, { value: '30', label: t('one month') }, { value: '90', label: t('three months') }, { value: '365', label: t('one year') }, { value: '', label: t('no expiry') }]} /></Field>
        </FieldGrid>
        <p className="text-xs leading-snug text-ink-soft">{t(role === 'editor' ? 'An editor key sees living relatives, and this data will reach the AI provider.' : 'A read-only key does not see living relatives.')}</p>
        {role === 'editor' && <SwitchRow title={t('Changes need review')} description={review ? t('Edits wait under Review until you or an editor accepts them.') : t('Edits apply at once and are kept in the history, where each can be undone.')} checked={review} onChange={setReview} />}
        {role === 'editor' && !review && <SwitchRow title={t('Deleting and bulk edits apply at once')} description={t('Deleting anything, and changing many people at once, skips review. Imports still wait for a person.')} checked={trustBulk} onChange={setTrustBulk} />}
        <Button className="self-start" disabled={!name.trim()}><KeyRound /> {t('Create key')}</Button>
      </form>
      {made && (
        <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-white p-3">
          <p className="font-medium">{t('The key is shown only once, save it.')}</p>
          <Segmented className="self-start" label={t('Connect to')} value={client} onChange={setClient} options={CLIENTS.map(([c, title, logo]) => ({ value: c, label: <>{logo && <Brand name={logo} size={13} />}{title === 'Another program' || title === 'Agent brief' ? t(title) : title}</> }))} />
          {FILES[client] && <p className="text-xs text-ink-soft">{t('Paste this into the file')} <code>{FILES[client]}</code></p>}
          {client === 'codex' && <p className="text-xs text-ink-soft">{t('Add the first line to your shell settings too, so the key is there on every run.')}</p>}
          <CopyField value={snippet} primary multiline />
        </div>
      )}
    </>
  )
}

export function TokensTab() {
  const t = useT()
  const asked = useQuery({ queryKey: qk.tokens, queryFn: () => api<KeyRow[]>('tokens') })
  const rows = (asked.data ?? []).filter((r) => !r.revokedAt)
  const { data: usage } = useQuery({ queryKey: qk.aiUsage, queryFn: () => api<{ tokens: { id: string; requests: number }[] }>('ai/usage') })
  const calls = usage && Object.fromEntries(usage.tokens.map((x) => [x.id, x.requests]))
  const origin = typeof location === 'undefined' ? '' : location.origin
  return (
    <SettingsPage>
      <NewKey />
      <Section title={t('Keys in use')}>
        {unanswered(asked) ? <NoAnswer query={asked} /> : asked.data && <KeyList rows={rows} calls={calls} />}
      </Section>
      <Disclosure level="section" title={t('External agents')}>
        <div className="mt-2 flex min-w-0 flex-col gap-2.5">
          <p className="text-xs leading-snug text-ink-soft">{t('Addresses for connecting to the archive directly.')}</p>
        <CopyField label={t('MCP address')} value={`${origin}/api/mcp`} />
        <div className="flex min-w-0 flex-col gap-1">
          <CopyField label={t('Description for programs in the OpenAPI format')} value={`${origin}/api/v1/openapi.json`} />
          <Button asChild size="sm" variant="ghost" className="self-start"><a href="/api/v1/openapi.json" target="_blank" rel="noreferrer"><ExternalLink /> {t('Open the description')}</a></Button>
        </div>
        </div>
      </Disclosure>
    </SettingsPage>
  )
}
