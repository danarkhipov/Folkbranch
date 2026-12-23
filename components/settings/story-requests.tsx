'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Mic } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { List, ListRow, Section } from '@/components/ui/section'
import { api, useApp, useLinkOrigin } from '@/lib/client'
import { personName } from '@/lib/types'
import { PersonPopover } from '../person-pickers'
import { LinkResult, QuestionPicker } from '../story-ask'
import { PickerButton } from '@/components/ui/select'
import { ActionButton } from '@/components/ui/action-button'
import { qk } from '@/lib/query-keys'

interface Request { id: string; about: string; tellerName: string; received: number }

/** For a relative who will never sign up: a link with one button, and what they send waits for review. */
export function StoryRequests() {
  const { t, graph, confirm: ask } = useApp()
  const qc = useQueryClient()
  const { data: rows = [] } = useQuery({ queryKey: qk.storyRequests, queryFn: () => api<Request[]>('story-requests') })
  const [personId, setPersonId] = useState('')
  const [tellerName, setTellerName] = useState('')
  const [question, setQuestion] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const person = graph.persons.find((p) => p.id === personId)
  const refresh = () => qc.invalidateQueries({ queryKey: qk.storyRequests })
  const origin = useLinkOrigin()
  return (
    <Section title={t('Ask for a story')} description={t('A link for one person: open it on a phone, press one big button and talk. No account, the archive stays out of sight, and the recording waits for your review.')}>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault()
        setError('')
        try {
          const { token } = await api<{ token: string }>('story-requests', { json: { personId, tellerName: tellerName.trim(), question: question.trim() } })
          setLink(`${origin}/tell/${token}`)
          setTellerName('')
          setQuestion('')
          refresh()
        } catch (x) {
          setError(String((x as Error).message ?? x))
        }
      }}>
        <div className="grid grid-cols-1 gap-3 @md:grid-cols-2">
          <Field label={t('Who the story is about')}>
            <PersonPopover onPick={setPersonId}><PickerButton>{person ? personName(person) : t('Choose a card')}</PickerButton></PersonPopover>
          </Field>
          <Field label={t('Who you are asking')}><Input maxLength={120} placeholder={t('For example, Grandma Nina')} value={tellerName} onChange={(e) => setTellerName(e.target.value)} /></Field>
        </div>
        <QuestionPicker value={question} onChange={setQuestion} />
        <Button className="self-start" disabled={!personId}><Mic /> {t('Create a story link')}</Button>
      </form>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {link && <LinkResult link={link} about={person ? personName(person) : ''} />}
      {rows.length > 0 && (
        <List>
          {rows.map((r) => <ListRow key={r.id} title={`${r.tellerName || t('No name')}: ${r.about}`} meta={`${t('Recordings received')}: ${r.received}`} actions={<ActionButton action="revoke" size="sm" variant="danger" title={`${t('Close the link')}: ${r.about}`} onClick={async () => { if (await ask(t('Close the link? No more recordings can be sent with it.'), t('Close'))) { await api(`story-requests/${r.id}`, { method: 'DELETE' }); refresh() } }}>{t('Close')}</ActionButton>} />)}
        </List>
      )}
    </Section>
  )
}
