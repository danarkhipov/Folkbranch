'use client'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Mic } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { List, ListRow, Section, FieldGrid } from '@/components/ui/section'
import { api, useApp, useDates, useLinkOrigin } from '@/lib/client'
import { personName } from '@/lib/types'
import { PersonPopover } from '../person-pickers'
import { LinkResult, QuestionPicker } from '../story-ask'
import { PickerButton } from '@/components/ui/select'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'
import { EmptyState } from '@/components/ui/empty-state'
import type { AccessOverview } from '@/lib/ops/access-overview'
import { seesWords } from './access-words'
import { Lines } from './key-list'
import { OpenForm } from './open-form'
import { Notice } from '@/components/ui/notice'

/** For a relative who will never sign up: a link with one button, and what they send waits for review. */
export function StoryRequests({ rows }: { rows: AccessOverview['stories'] }) {
  const { t, lang, confirm: ask } = useApp()
  const fmt = useDates()
  const qc = useQueryClient()
  const refresh = () => Promise.all([qk.access, qk.storyRequests].map((queryKey) => qc.invalidateQueries({ queryKey })))
  const close = async (id: string) => {
    if (!await ask(t('Close the link? No more recordings can be sent with it.'), t('Close'))) return
    await api(`story-requests/${id}`, { method: 'DELETE' })
    await refresh()
  }
  return (
    <Section title={t('Links that ask for a story')} description={t('A link for one person: open it on a phone, press one big button and talk. No account, the archive stays out of sight, and the recording waits for your review.')}>
      {!rows.length && <EmptyState title={t('No such link is open.')} />}
      <List>
        {rows.map((r) => <ListRow key={r.id} title={`${r.tellerName || t('No name')}: ${r.about}`} meta={<Lines>
          <span>{seesWords(lang, r.can)}</span>
          <span className="text-ink-faint">{[r.expiresAt ? t('before {date}').replace('{date}', () => fmt.moment(r.expiresAt!)) : t('Until I close it'), `${t('Recordings received')}: ${r.received}`].join(' · ')}</span>
        </Lines>} actions={<ActionButton action="revoke" size="sm" variant="danger" title={`${t('Close the link')}: ${r.about}`} onClick={() => void close(r.id)}>{t('Close the link')}</ActionButton>} />)}
      </List>
      <OpenForm label={t('Ask for a story')} icon={Mic}><AskForm onMade={refresh} /></OpenForm>
    </Section>
  )
}

function AskForm({ onMade }: { onMade: () => void }) {
  const { t, graph } = useApp()
  const [personId, setPersonId] = useState('')
  const [tellerName, setTellerName] = useState('')
  const [question, setQuestion] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const person = graph.persons.find((p) => p.id === personId)
  const origin = useLinkOrigin()
  return (
    <>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault()
        setError('')
        try {
          const { token } = await api<{ token: string }>('story-requests', { json: { personId, tellerName: tellerName.trim(), question: question.trim() } })
          setLink(`${origin}/tell/${token}`)
          setTellerName('')
          setQuestion('')
          onMade()
        } catch (x) {
          setError(String((x as Error).message ?? x))
        }
      }}>
        <FieldGrid>
          <Field label={t('Who the story is about')}>
            <PersonPopover onPick={setPersonId}><PickerButton>{person ? personName(person) : t('Choose a card')}</PickerButton></PersonPopover>
          </Field>
          <Field label={t('Who you are asking')}><Input maxLength={120} placeholder={t('For example, Grandma Nina')} value={tellerName} onChange={(e) => setTellerName(e.target.value)} /></Field>
        </FieldGrid>
        <QuestionPicker value={question} onChange={setQuestion} />
        <Button className="self-start" disabled={!personId}><Mic /> {t('Create a story link')}</Button>
      </form>
      {error && <Notice>{error}</Notice>}
      {link && <LinkResult link={link} about={person ? personName(person) : ''} />}
    </>
  )
}
