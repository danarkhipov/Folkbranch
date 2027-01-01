'use client'
import { may } from '@/lib/access/policy'
import { isLiving } from '@/lib/life'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut, MonitorX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Section, SettingsPage } from '@/components/ui/section'
import { Select, PickerButton } from '@/components/ui/select'
import { api, useApp, useWords } from '@/lib/client'
import { activeApiTransport } from '@/lib/api-transport'
import { serverUp } from '@/lib/http'
import { signOut, signOutQuestions, unsentAtSignOut } from '@/lib/sign-out'
import { LANGS, langOption, setLangCookie, setPageLang } from '@/lib/languages'
import { personName, type Lang } from '@/lib/types'
import type { SignInMethods } from '@/lib/sign-in-methods'
import { MailCode, OAuthButtons, TelegramButton, authPost } from '../sign-in-buttons'
import { PersonPopover } from '../person-pickers'
import { DateFormatChoice } from './date-format'
import { AssistantShownChoice } from './assistant-shown'
import { roleHelp } from './roles'
import { roleWord } from '@/lib/role-change'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { ABOUT } from '@/lib/about-info'
import { translate } from '@/lib/i18n'
import { Notice } from '@/components/ui/notice'

// What this account can come back with. Asked once and shared: the ways to sign in show it, and the sign-out question
// reads it. `always`: without a connection the question must get "no answer" at once, not wait for the line to return.
const MY_ACCOUNTS = { queryKey: qk.myAccounts, networkMode: 'always' as const, queryFn: async () => ((await (await fetch('/api/auth/list-accounts')).json()) as { providerId: string }[]).map((a) => a.providerId) }
const MY_EMAIL = { queryKey: qk.myEmail, networkMode: 'always' as const, queryFn: async () => ((await (await fetch('/api/auth/get-session')).json())?.user?.email as string | undefined) ?? '' }

/** Who I am here: my card on the chart, how I get back in, where I am signed in. */
export function Account({ providers }: { providers: SignInMethods }) {
  const { t, me, byId, notify, confirm, lang } = useApp()
  const router = useRouter()
  const qc = useQueryClient()
  const mine = me.personId ? byId.get(me.personId) : null
  const chooseLang = async (next: Lang) => {
    // The server draws the page again in the new language: asked without it, the browser would leave the app for the
    // "no connection" page. The demo has no server and draws its own.
    if (!activeApiTransport() && !(await serverUp())) return notify(t('That did not work. Check the connection and try again.'))
    setLangCookie(next)
    setPageLang(next)
    router.refresh()
  }
  const claim = async (personId: string | null) => {
    try {
      await api('me', { method: 'PATCH', json: { personId } })
      location.reload()
    } catch (e) {
      notify((e as Error).message)
    }
  }
  const canLink = may(me, 'app.use') && !!(providers.google || providers.yandex || providers.vk || providers.telegram || providers.email)
  const askAndLeave = async () => {
    const [first, second] = signOutQuestions(t, await unsentAtSignOut(me.id))
    if (first && !(await confirm(first, t('Sign out'), second))) return
    // Someone who came in by an invitation link and linked no other way has no road back but a new link.
    const [accounts, mail] = await Promise.all([qc.fetchQuery(MY_ACCOUNTS).catch(() => null), qc.fetchQuery(MY_EMAIL).catch(() => '')])
    const noWayBack = accounts && !accounts.length && (!mail || mail.endsWith('.invalid'))
    if (noWayBack && !(await confirm(t('You came in by an invitation and linked no email or account. After signing out, you can only come back with a new link from the owner.'), t('Sign out anyway'), canLink ? t('You can link an email or account above, under Sign in without a link.') : undefined))) return
    try { await signOut(me.id) } catch { notify(t('You are still signed in: signing out did not work. Check the connection and try again.')) }
  }
  // What is unsent gets a few seconds to go before anything is asked: the button shows that it was heard, and hears one press.
  const [leaving, setLeaving] = useState(false)
  const leave = async () => { setLeaving(true); try { await askAndLeave() } finally { setLeaving(false) } }
  const leaveOthers = async () => {
    const res = await fetch('/api/auth/revoke-other-sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null)
    notify(res?.ok ? t('Other devices are signed out') : t('The other devices are still signed in: that did not work. Check the connection and try again.'))
  }
  return (
    <SettingsPage>
      <Section title={`${me.name} · ${roleWord(t, me.role)}`} description={roleHelp(t, me.role)} />
      <Section title={t('Interface language')} description={t('For you on this device only. The archive keeps its own language.')}>
        <Select aria-label={t('Interface language')} value={lang} onChange={(next) => void chooseLang(next as Lang)} options={LANGS.map(langOption)} />
      </Section>
      {may(me, 'app.use') && <DateFormatChoice own />}
      {may(me, 'app.use') && <AssistantShownChoice />}
      {may(me, 'card.claim') && (
        <Section title={t('My card on the chart')} description={t('The chart will then show how each person is related to you. Only a living person can be chosen.')}>
          <div className="flex flex-wrap items-center gap-2">
            <PersonPopover onPick={claim} exclude={[...byId.values()].filter((p) => !isLiving(p)).map((p) => p.id)}>
              <PickerButton className="min-w-48 max-w-64">{mine ? personName(mine) : t('Choose yourself')}</PickerButton>
            </PersonPopover>
            {mine && <ActionButton action="remove" type="button" size="sm" variant="ghost" onClick={() => claim(null)} />}
          </div>
        </Section>
      )}
      {canLink && <SignInWays providers={providers} />}
      <Section title={t('Devices')} description={t('If you lost a phone or signed in on someone else\'s computer, sign out of other devices. You can come back with a new link or a linked account.')}>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={leaveOthers}><MonitorX /> {t('Sign out on other devices')}</Button>
          <Button type="button" variant="secondary" leading={LogOut} loading={leaving} onClick={leave}>{t('Sign out on this device')}</Button>
        </div>
      </Section>
      <AboutProgram />
    </SettingsPage>
  )
}

/** The licence, the source of this very version and whose data it uses: for everyone who uses this copy, readers included. */
function AboutProgram() {
  const { t, lang } = useWords()
  const link = 'inline-flex min-h-8 items-center underline underline-offset-2'
  return (
    <Section title={t('About Folkbranch')} description={t('Free software under the GNU AGPL-3.0 licence, with no warranty.')}>
      <p className="flex flex-wrap gap-x-4">
        <a className={link} href={`${ABOUT.source}/tree/v${ABOUT.version}`} target="_blank" rel="noopener noreferrer">{translate(lang, 'Source code of version {version}', { version: ABOUT.version })}</a>
        <a className={link} href="/third-party-notices.txt" target="_blank" rel="noopener">{t('Licences of what comes with it')}</a>
      </p>
      <p className="text-xs text-ink-soft">{t('Place names: GeoNames (CC BY 4.0). Built-in map: Natural Earth (public domain).')}</p>
    </Section>
  )
}

/** What this account can come back in with, besides a new link. */
function SignInWays({ providers }: { providers: SignInMethods }) {
  const { t, notify } = useWords()
  const qc = useQueryClient()
  const { data: accounts = [] } = useQuery(MY_ACCOUNTS)
  const { data: email } = useQuery(MY_EMAIL)
  // Relatives who came by a link have a stand-in address; it is not shown as theirs.
  const realEmail = email && !/\.invalid$/.test(email) ? email : ''
  const [mailOpen, setMailOpen] = useState(false)
  const [telegramError, setTelegramError] = useState('')
  const telegram = async (data: Record<string, unknown>) => {
    const r = await authPost('/api/auth/family/telegram/link', data)
    if (r.ok) { notify(t('Telegram linked')); void qc.invalidateQueries({ queryKey: qk.myAccounts }) }
    else setTelegramError(r.status === 409 ? t('This Telegram is already linked to someone else in the archive.') : t('Telegram did not confirm the sign-in. Please try again.'))
  }
  return (
    <Section title={t('Sign in without a link')} description={t('Link a convenient way to sign in again without a new link.')}>
      <div className="flex flex-wrap gap-2">
        <OAuthButtons methods={providers} t={t} link linked={accounts} />
      </div>
      {providers.telegram && (
        <div className="flex flex-col items-start gap-1">
          {accounts.includes('telegram') ? <p className="text-sm">{t('Telegram: linked')}</p> : <TelegramButton bot={providers.telegram} onAuth={telegram} />}
          {telegramError && <Notice size="sm">{telegramError}</Notice>}
        </div>
      )}
      {providers.email && (
        <div className="flex max-w-sm flex-col gap-2">
          <p className="text-sm break-anywhere">{realEmail ? `${t('Email for signing in')}: ${realEmail}` : t('Add an email, and a sign-in code will come to it.')}</p>
          {mailOpen
            ? <MailCode t={t} mode="change" onDone={() => { setMailOpen(false); notify(t('Email saved')); void qc.invalidateQueries({ queryKey: qk.myEmail }) }} />
            : <Button type="button" variant="secondary" className="self-start" onClick={() => setMailOpen(true)}>{realEmail ? t('Change the email') : t('Add an email')}</Button>}
        </div>
      )}
    </Section>
  )
}
