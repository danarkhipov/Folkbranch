// The box a message is written in: files, dictation, which model answers, and sending.
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ChatStatus } from 'ai'
import { ArrowUp, Paperclip } from 'lucide-react'
import { PromptInput, PromptInputBody, PromptInputButton, PromptInputFooter, PromptInputSubmit, PromptInputTextarea, PromptInputTools, usePromptInputAttachments, type PromptInputMessage } from '@/components/ai-elements/prompt-input'
import { CloseButton } from '@/components/ui/icon-button'
import { Select } from '@/components/ui/select'
import { api, useT } from '@/lib/client'
import { qk } from '@/lib/query-keys'
import { DictateButton } from './dictate-button'

export type Pick = { provider: string; model: string } | null

interface Props {
  userId: string
  status: ChatStatus
  /** The assistant waits for an answer about a step: nothing new is sent until it gets one. */
  waiting: boolean
  /** The demo's copy has no messages left; `capText` says so. */
  capped: boolean
  capText: string
  /** The browser demo's assistant takes words only. */
  textOnly: boolean
  pick: Pick
  onPick: (p: Pick) => void
  onSubmit: (message: PromptInputMessage) => Promise<void>
  onStop: () => void
  onError: (message: string) => void
}

export function Composer({ userId, status, waiting, capped, capText, textOnly, pick, onPick, onSubmit, onStop, onError }: Props) {
  const t = useT()
  return (
    <PromptInput className="composer px-2 pb-2 pt-1" multiple maxFileSize={40 * 1024 * 1024} onError={(e) => onError(e.message)} onSubmit={onSubmit}>
      {!textOnly && <AttachedFiles />}
      <PromptInputBody>
        <PromptInputTextarea spellCheck aria-label={t('Message to the assistant')} placeholder={capped ? capText : t(waiting ? 'Answer the question above first' : 'Ask, or ask for a change…')} disabled={waiting || capped} />
      </PromptInputBody>
      <PromptInputFooter>
        {!textOnly && <PromptInputTools><AttachButton /><DictateButton /><ModelPick userId={userId} pick={pick} onPick={onPick} /></PromptInputTools>}
        <PromptInputSubmit labels={{ send: t('Send'), stop: t('Stop') }} status={status} onStop={onStop} disabled={waiting || capped} className="size-7 rounded-full">{status === 'submitted' || status === 'streaming' ? undefined : <ArrowUp className="size-4" />}</PromptInputSubmit>
      </PromptInputFooter>
    </PromptInput>
  )
}

const pickKey = (userId: string) => `folkbranch-model:${userId}`
export function readPick(userId: string): Pick {
  try { return JSON.parse(localStorage.getItem(pickKey(userId)) ?? 'null') } catch { return null }
}

/** The service and model for the next answers, from those the owner added; shown only when there is a choice. */
function ModelPick({ userId, pick, onPick }: { userId: string; pick: Pick; onPick: (p: Pick) => void }) {
  const t = useT()
  const { data: choices = [] } = useQuery({ queryKey: qk.assistantChoices, queryFn: () => api<{ provider: string; label: string; model: string; modelLabel: string; current: boolean }[]>('assistant/choices'), staleTime: 60_000 })
  const value = pick ? `${pick.provider}|${pick.model}` : ''
  // A pick the owner has since removed falls back to the default.
  const known = !pick || choices.some((c) => `${c.provider}|${c.model}` === value)
  useEffect(() => { if (choices.length && !known) onPick(null) }, [choices.length, known, onPick])
  if (choices.length < 2) return null
  const choose = (v: string) => {
    const c = choices.find((x) => `${x.provider}|${x.model}` === v)
    const next = c && !c.current ? { provider: c.provider, model: c.model } : null
    onPick(next)
    try { if (next) localStorage.setItem(pickKey(userId), JSON.stringify(next)); else localStorage.removeItem(pickKey(userId)) } catch { /* private mode keeps it for this page only */ }
  }
  return (
    <Select size="quiet" className="max-w-[180px]" aria-label={t('Who answers')} title={t('Who answers')} value={known ? value : ''} onChange={choose}
      options={[{ value: '', label: t('The owner\'s choice') }, ...choices.map((c) => ({ value: `${c.provider}|${c.model}`, label: `${t(c.label)} · ${c.modelLabel}` }))]} />
  )
}

function AttachButton() {
  const t = useT()
  const files = usePromptInputAttachments()
  return <PromptInputButton aria-label={t('Attach a file')} title={t('Attach a file')} onClick={() => files.openFileDialog()}><Paperclip size={15} /></PromptInputButton>
}

function AttachedFiles() {
  const files = usePromptInputAttachments()
  if (!files.files.length) return null
  return (
    <div className="flex w-full flex-wrap gap-1 p-1 text-xs">
      {files.files.map((f) => (
        <span key={f.id} className="flex max-w-40 items-center gap-1 rounded border border-border px-1.5 py-0.5">
          <span className="truncate">{f.filename}</span>
          <CloseButton size="inline" action="remove" onClick={() => files.remove(f.id)} />
        </span>
      ))}
    </div>
  )
}
