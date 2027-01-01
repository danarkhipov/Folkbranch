'use client'
import './access.css'
import { Resettable } from '@/components/ui/resettable'
import { isLiving } from '@/lib/life'
import { useState, type ComponentType, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Link2, MonitorX, UserPlus, Users } from 'lucide-react'
import { AssistantIcon } from '../assistant-icon'
import { Button } from '@/components/ui/button'
import { CopyField } from '@/components/ui/copy'
import { EmptyState } from '@/components/ui/empty-state'
import { Field } from '@/components/ui/field'
import { IconButton } from '@/components/ui/icon-button'
import { SearchField } from '@/components/ui/search-field'
import { Input } from '@/components/ui/input'
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { Disclosure, List, ListRow, Section, FieldGrid, SettingsPage } from '@/components/ui/section'
import { Select, PickerButton } from '@/components/ui/select'
import { api, useApp, useDates, useLinkOrigin, useT, useWords } from '@/lib/client'
import { translate } from '@/lib/i18n'
import type { AccessLine } from '@/lib/ops/access-log'
import type { AccessOverview } from '@/lib/ops/access-overview'
import { roleChange, roleWord } from '@/lib/role-change'
import { personName, type Role } from '@/lib/types'
import { PersonPopover } from '../person-pickers'
import { actWords, answersReaders, seesWords } from './access-words'
import { KeyList, Lines } from './key-list'
import { NewKey } from './tokens'
import { OpenForm } from './open-form'
import { INVITE_ROLES, ROLES, roleHelp } from './roles'
import { FamilyFile, ViewLinks } from './share-links'
import { StoryRequests } from './story-requests'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { NoAnswer, unanswered } from '@/components/ui/no-answer'

type Person = AccessOverview['people'][number]
type Go = (section: 'assistant') => void

/** Who can get in, what each sees and may do, and where each is changed: people, links, keys and the assistant on one page. */
export function AccessPage({ onGo, assistantAccess: Controls }: { onGo: Go; assistantAccess: ComponentType<{ on: boolean; readers: boolean }> }) {
  const t = useT()
  const asked = useQuery({ queryKey: qk.access, queryFn: () => api<AccessOverview>('access') })
  const data = asked.data
  if (!data) return unanswered(asked) ? <NoAnswer query={asked} /> : <div className="h-40" />
  return (
    <SettingsPage>
      <WhoSeesLiving data={data} />
      <People data={data} />
      <ViewLinks links={data.links} />
      <StoryRequests rows={data.stories} />
      <Section title={t('Keys for programs')}>
        <NewKey>{(form) => <OpenForm label={t('Make a key')} icon={KeyRound}>{form}</OpenForm>}</NewKey>
        <KeyList rows={data.keys} />
      </Section>
      <Assistant data={data.assistant} onGo={onGo}><Controls on={data.assistant.on} readers={data.assistant.readers} /></Assistant>
      <FamilyFile />
      <Log />
    </SettingsPage>
  )
}

/** The same question the whole page answers, first and in a few lines. */
function WhoSeesLiving({ data }: { data: AccessOverview }) {
  const { t, me, lang } = useApp()
  const [now] = useState(() => Date.now())
  const some = (all: string[]) => (all.length > 6 ? translate(lang, '{names} and {n} more', { names: all.slice(0, 5).join(', '), n: all.length - 5 }) : all.join(', '))
  const people = data.people.filter((p) => p.can.living).map((p) => (p.id === me.id ? `${p.name} (${t('you')})` : p.name))
  const keys = data.keys.filter((k) => k.can.living && (!k.expiresAt || k.expiresAt > now)).map((k) => k.name)
  const lines: [ReactNode, string][] = [
    [<Users key="people" size={15} />, some(people)],
    ...(keys.length ? [[<KeyRound key="keys" size={15} />, `${t('Programs with a key')}: ${some(keys)}`] as [ReactNode, string]] : []),
    ...(data.assistant.on && data.assistant.can.living ? [[<AssistantIcon key="ai" size={15} />, translate(lang, 'The assistant, when you or an editor asks: what it reads goes to {service}', { service: data.assistant.service ?? '' })] as [ReactNode, string]] : []),
  ]
  return (
    <Section title={t('Who sees living relatives now')}>
      <ul data-test="sees-living" className="flex flex-col gap-1.5">
        {lines.map(([icon, text], i) => <li key={i} className="flex gap-2.5"><span className="mt-0.5 flex-none text-ink-soft" aria-hidden>{icon}</span><span className="min-w-0 wrap-break-word">{text}</span></li>)}
      </ul>
      <p className="text-xs leading-snug text-ink-soft">{t('Other people see unnamed cards for living relatives. Readers can see their own card if you link it.')}</p>
    </Section>
  )
}

/** On the first-run screen, before there is anything to look over: the people alone. */
export function Access() {
  const asked = useQuery({ queryKey: qk.access, queryFn: () => api<AccessOverview>('access') })
  if (!asked.data) return unanswered(asked) ? <NoAnswer query={asked} /> : <div className="h-40" />
  return <SettingsPage><People data={asked.data} /></SettingsPage>
}

function People({ data }: { data: AccessOverview }) {
  const [search, setSearch] = useState('')
  const { t, lang, byId, confirm: ask } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: qk.access })
  const cardName = (id: string | null) => { const p = id ? byId.get(id) : null; return p ? personName(p) : null }
  const cancel = async (i: { id: string; name: string }) => {
    if (!await ask(translate(lang, 'Cancel the invitation: {name}?', { name: i.name }), t('Cancel invitation'), t('The link already sent will stop working.'))) return
    await api(`invites/${i.id}`, { method: 'DELETE' })
    await refresh()
  }
  const query = search.trim().toLocaleLowerCase(lang)
  const matches = (person: { name: string }) => person.name.toLocaleLowerCase(lang).includes(query)
  const people = data.people.filter(matches)
  const invites = data.invites.filter(matches)
  const taken = data.people.flatMap((p) => p.personId ?? [])
  return (
    <>
      <Section title={t('People with access')}>
        <OpenForm label={t('Invite someone')} icon={UserPlus}><InviteForm onMade={refresh} /></OpenForm>
        {data.people.length + data.invites.length < 2 && <EmptyState title={t('Nobody but you has access yet. Send a relative a link: it lets them in, and you choose what they may do.')} />}
        {(data.people.length + data.invites.length > 6 || search) && <SearchField aria-label={t('Search by name…')} placeholder={t('Search by name…')} value={search} onValueChange={setSearch} />}
        {!people.length && !invites.length && <EmptyState title={t('Nothing found.')} />}
        {!!people.length && <List>
          {people.map((u) => <PersonLine key={u.id} user={u} card={cardName(u.personId)} taken={taken} refresh={refresh} />)}
        </List>}
      </Section>
      {!!invites.length && <Section title={t('Pending invitations')}>
        <List>
          {invites.map((i) => <ListRow key={i.id} title={i.name} meta={<Lines>
            <span>{roleWord(t, i.role)} · {seesWords(lang, i.can, cardName(i.personId))}</span>
            <span className="text-ink-faint">{i.again ? t('New sign-in link, not used yet') : t('Invited, has not signed in yet')} · {t('before {date}').replace('{date}', () => fmt.moment(i.expiresAt))}</span>
          </Lines>} actions={<ActionButton action="revoke" size="sm" variant="secondary" tone={undefined} title={`${t('Cancel invitation')}: ${i.name}`} onClick={() => void cancel(i)}>{t('Cancel invitation')}</ActionButton>} />)}
        </List>
      </Section>}
    </>
  )
}

function InviteForm({ onMade }: { onMade: () => void }) {
  const { t, byId } = useApp()
  const origin = useLinkOrigin()
  const [name, setName] = useState('')
  // The narrower role until the owner chooses: a link handed to the wrong person then shows no living relative.
  const [role, setRole] = useState<Role>('reader')
  const [personId, setPersonId] = useState<string | null>(null)
  const [link, setLink] = useState('')
  const person = personId ? byId.get(personId) : null
  return (
    <form className="flex flex-col gap-3" onSubmit={async (e) => {
      e.preventDefault()
      if (!name.trim()) return
      const { token } = await api<{ token: string }>('invites', { json: { name: name.trim(), role, personId } })
      setLink(`${origin}/invite/${token}`)
      setName('')
      setPersonId(null)
      setRole('reader')
      onMade()
    }}>
      <p className="text-xs leading-snug text-ink-soft">{t('You get a link and send it yourself. It works once and lasts 30 days.')}</p>
      <Field label={t('Given name')}><Input required placeholder={t('For example, Aunt Helen')} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <FieldGrid>
        <Field label={t('What they can do')} hint={roleHelp(t, role)}><Select aria-label={t('What they can do')} value={role} onChange={(v) => setRole(v as Role)} options={INVITE_ROLES.map((r) => ({ value: r, label: roleWord(t, r) }))} /></Field>
        <Field group label={t('Their card on the chart (optional)')} hint={role === 'reader' && person ? t('They will see this one living person in full. Other living relatives stay hidden.') : t('The chart will show this person how everyone is related to them.')}>
          <Resettable active={!!personId} label={t('Unlink their card')} onReset={() => setPersonId(null)}>
            <PersonPopover onPick={setPersonId} exclude={[...byId.values()].filter((p) => !isLiving(p)).map((p) => p.id)}>
              <PickerButton aria-label={t('Their card on the chart (optional)')}>{person ? personName(person) : t('Choose a card')}</PickerButton>
            </PersonPopover>
          </Resettable>
        </Field>
      </FieldGrid>
      <Button className="self-start" disabled={!name.trim()} title={name.trim() ? undefined : t('Enter a name first')}><Link2 /> {t('Create link')}</Button>
      {link && <CopyField label={t('Send this link to the person')} value={link} primary />}
    </form>
  )
}

function PersonLine({ user: u, card, taken, refresh }: { user: Person; card: string | null; taken: string[]; refresh: () => Promise<unknown> }) {
  const { t, me, lang, byId, notify, confirm: ask } = useApp()
  const origin = useLinkOrigin()
  const [link, setLink] = useState('')
  const named = (r: Role) => roleWord(t, r)
  const mine = u.id === me.id
  /** Never by one slip of the pointer: the question says what the person will see and do from now on. */
  const changeRole = async (to: Role) => {
    if (to === u.role) return
    const what = roleChange(t, u.role, to)
    const yes = to === 'owner'
      ? await ask(t('Make {name} an owner?').replace('{name}', () => u.name), t('Make an owner'), what)
      : await ask(t('Change the role of {name}: {from} → {to}?').replace('{from}', () => named(u.role)).replace('{to}', () => named(to)).replace('{name}', () => u.name), t('Change the role'), what, to === 'editor' && u.role === 'reader')
    if (!yes) return
    await api(`users/${u.id}`, { method: 'PATCH', json: { role: to } })
    await refresh()
  }
  const newLink = async () => {
    const { token } = await api<{ token: string }>('invites', { json: { name: u.name, role: u.role, userId: u.id } })
    setLink(`${origin}/invite/${token}`)
    await refresh()
  }
  const signOut = async () => {
    if (!await ask(translate(lang, 'Sign {name} out on all devices?', { name: u.name }), t('Sign out on all devices'), t('They are signed out everywhere at once. To come back they need a new sign-in link, or a way of signing in they have linked. Their role and their edits stay.'))) return
    await api(`users/${u.id}/sign-out`, { method: 'POST' })
    await refresh()
    notify(translate(lang, 'Signed out on all devices: {name}', { name: u.name }))
  }
  const linkCard = async (personId: string | null) => {
    if (personId) {
      const name = personName(byId.get(personId)!)
      const what = u.can.living ? t('The chart will show this person how everyone is related to them.') : t('They will see this one living person in full. Other living relatives stay hidden.')
      if (!await ask(translate(lang, 'Is {card} the card of {name}?', { card: name, name: u.name }), t('Link the card'), what, true)) return
    }
    await api(`users/${u.id}/card`, { method: 'PUT', json: { personId } })
    await refresh()
  }
  const remove = async () => {
    if (!await ask(t('Remove access: {name}?').replace('{name}', () => u.name), t('Remove access'), t('They can no longer sign in. Their edits stay. Their conversations with the AI assistant are deleted.'))) return
    await api(`users/${u.id}`, { method: 'DELETE' })
    await refresh()
  }
  return (
    <div className="access-person flex min-w-0 flex-col">
      <ListRow title={mine ? `${u.name} (${t('you')})` : u.name} meta={<Lines>
        <span>{mine && `${roleWord(t, u.role)} · `}{seesWords(lang, u.can, card)}</span>
        {!mine && !u.personId && <PersonPopover onPick={(id) => void linkCard(id)} exclude={[...byId.values()].filter((p) => !isLiving(p) || taken.includes(p.id)).map((p) => p.id)}>
          <Button size="xs" variant="link" tone="accent" className="self-start text-left" aria-label={`${t('Link to their card')}: ${u.name}`}>{t('Link to their card')}</Button>
        </PersonPopover>}
        <span className="text-ink-faint">{[u.can.living && card && translate(lang, 'Their card: {name}', { name: card }), u.devices ? translate(lang, 'Devices signed in: {n}', { n: u.devices }) : t('Not signed in on any device')].filter(Boolean).join(' · ')}</span>
      </Lines>} actions={mine ? undefined : <>
        <Select size="sm" className="w-40" aria-label={`${t('What they can do')}: ${u.name}`} value={u.role} onChange={(v) => void changeRole(v as Role)} options={ROLES.filter((r) => r !== 'owner' || u.role === 'owner').map((r) => ({ value: r, label: named(r) }))} />
        <Menu>
          <MenuTrigger asChild><IconButton data-access-more="" action="more" size="sm" aria-label={`${t('More')}: ${u.name}`} /></MenuTrigger>
          <MenuContent aria-label={u.name}>
            <MenuItem action="link" onSelect={() => void newLink()}>{t('New sign-in link')}</MenuItem>
            <MenuItem icon={MonitorX} disabled={!u.devices} onSelect={() => void signOut()}>{t('Sign out on all devices')}</MenuItem>
            {u.role !== 'owner' && <MenuItem icon={KeyRound} onSelect={() => void changeRole('owner')}>{t('Make an owner')}</MenuItem>}
            {u.personId && <MenuItem action="unlink" onSelect={() => void linkCard(null)}>{t('Unlink their card')}</MenuItem>}
            <MenuSeparator />
            <MenuItem action="revoke" onSelect={() => void remove()}>{t('Remove access')}</MenuItem>
          </MenuContent>
        </Menu>
      </>} />
      {link && (
        <div className="mx-2 mb-2 flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-white p-3">
          <CopyField label={t('Send this link to the person')} value={link} primary />
          {u.devices > 0 && <>
            <p className="text-xs leading-snug text-ink-soft">{t('Devices where they are signed in stay signed in. If a phone was lost, sign them out there too: the new link will still work.')}</p>
            <Button type="button" size="sm" variant="secondary" className="self-start" onClick={() => void signOut()}><MonitorX /> {t('Sign out on all devices')}</Button>
          </>}
        </div>
      )}
    </div>
  )
}

function Assistant({ data: a, onGo, children }: { data: AccessOverview['assistant']; onGo: Go; children: ReactNode }) {
  const { t, lang } = useWords()
  const service = a.service ?? ''
  return (
    <Section title={t('AI assistant')}>
      {a.on ? <Lines>
        <span>{answersReaders(a.readers) ? translate(lang, 'Answers everyone with an account through {service}.', { service }) : translate(lang, 'Answers you and the editors through {service}.', { service })}</span>
        <span className="block max-w-[30rem] text-xs text-ink-soft">{[
          a.can.living && t('What it reads goes to that service: when you or an editor asks, living relatives too.'),
          a.readers && !a.canForReader.living && t('When a reader asks, living relatives are left out.'),
          a.can.edit === 'ask' && translate(lang, 'It asks before each change. You can let up to {count} ordinary edits go ahead without asking in one conversation; deletions are always asked about.', { count: a.unasked }),
        ].filter(Boolean).join(' ')}</span>
      </Lines> : <EmptyState title={t('Off. Nothing in the archive goes to a service through it.')} />}
      {a.service && children}
      <Button type="button" variant="secondary" className="self-start" onClick={() => onGo('assistant')}>{t('Open assistant settings')}</Button>
    </Section>
  )
}

const FIRST = 15

/** Folded: it is asked for when something looks wrong, not read every day. */
function Log() {
  const { t, lang } = useWords()
  const fmt = useDates()
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const asked = useQuery({ queryKey: qk.accessLog, queryFn: () => api<AccessLine[]>('access/log'), enabled: open })
  const lines = asked.data
  const by = (l: AccessLine) => (l.server ? t('on the server itself') : l.by)
  return (
    <Disclosure level="section" title={t('Access log')} open={open} onToggle={setOpen}>
      <div className="mt-2 flex min-w-0 flex-col gap-2.5">
        <p className="text-xs leading-snug text-ink-soft">{t('Who gave or took away access, and when. Changes of roles, closed access and sign-outs are written down from version 1.13 on.')}</p>
        {unanswered(asked) ? <NoAnswer query={asked} /> : lines && !lines.length && <EmptyState title={t('Nothing yet.')} />}
        <List>
          {lines?.slice(0, all ? undefined : FIRST).map((l, i) => <ListRow key={`${l.at}:${i}`} title={actWords(lang, l, (r) => roleWord(t, r))} meta={[fmt.stamp(l.at), by(l)].filter(Boolean).join(' · ')} />)}
        </List>
        {!all && lines && lines.length > FIRST && <Button type="button" variant="link" size="sm" tone="accent" className="self-start" onClick={() => setAll(true)}>{t('Show all')}</Button>}
      </div>
    </Disclosure>
  )
}
