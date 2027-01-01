'use client'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useFormCopy, api, useWords } from '@/lib/client'
import { personName, type Person } from '@/lib/types'
import type { Proposal } from '@/lib/ops/proposals'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { qk } from '@/lib/query-keys'
import { Notice } from '@/components/ui/notice'
import { FieldGrid } from '@/components/ui/section'

const FIELDS: [keyof Person & string, string][] = [
  ['givenName', 'Given name'], ['patronymic', 'Patronymic'], ['surname', 'Surname'], ['maidenName', 'Maiden name'],
  ['birthDate', 'Date of birth_label'], ['birthPlace', 'Birthplace'], ['deathDate', 'Date of death_label'], ['deathPlace', 'Place of death'],
]
const STATUS: Record<string, string> = { pending: 'Waiting for review', applied: 'Accepted', rejected: 'Rejected' }

/** A reader's way to say what is wrong. The archive stays as it is until someone accepts. */
export function SuggestDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const { t, notify } = useWords()
  const qc = useQueryClient()
  const { data: mine = [] } = useQuery({ queryKey: qk.myProposals, queryFn: () => api<Proposal[]>('proposals/mine') })
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map(([k]) => [k, String(person[k] ?? '')])))
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  useFormCopy(t('Suggest a correction'), JSON.stringify([values, text, note]), { local: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent>
        <DialogTitle>{t('Suggest a correction')}: {personName(person)}</DialogTitle>
        <form className="flex flex-col gap-3" onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            await api('proposals/suggest', { json: { personId: person.id, patch: values, text, note } })
            await qc.invalidateQueries({ queryKey: qk.myProposals })
            notify(t('Suggestion sent. The owner or an editor will review it.'))
            onClose()
          } catch (x) {
            setError(String((x as Error).message ?? x))
            setBusy(false)
          }
        }}>
          <p className="text-sm text-ink-soft">{t('Change what is wrong. Nothing changes in the archive until the correction is accepted.')}</p>
          <FieldGrid by="screen">
            {FIELDS.map(([k, label]) => (
              <Field key={k} label={t(label)}>
                <Input maxLength={120} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
              </Field>
            ))}
          </FieldGrid>
          <Field label={t('Anything else to add')}>
            <Textarea className="min-h-20" maxLength={4000} prose value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label={t('How do you know')}>
            <Input maxLength={300} placeholder={t('For example, from an aunt or a letter')} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && <Notice size="sm">{error}</Notice>}
          <Button className="self-start" disabled={busy}>{t('Send')}</Button>
        </form>
        {mine.length > 0 && (
          <section className="text-sm">
            <h4 className="font-medium mb-1">{t('Your suggestions')}</h4>
            {mine.slice(0, 5).flatMap((d) => d.ops.map((o, i) => (
              <div key={`${d.id}.${i}`} className="flex items-baseline gap-2 py-0.5">
                <span className="truncate flex-1">{o.text}</span>
                <span className="text-xs text-ink-soft whitespace-nowrap">{t(STATUS[d.status] ?? d.status)}</span>
              </div>
            )))}
          </section>
        )}
      </DialogContent>
    </Dialog>
  )
}
