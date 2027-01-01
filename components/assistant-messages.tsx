// The conversation as it reads: what was asked, what was done on the way, the answer, and taking an answer back.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { getToolName, isToolUIPart, type ToolUIPart, type UIMessage } from 'ai'
import { Message, MessageContent, MessageResponse } from '@/components/ai-elements/message'
import { ActionButton } from '@/components/ui/action-button'
import { api, refreshAfter, undoFailure, useWords } from '@/lib/client'
import { FilePart } from './assistant-file'
import { groupSteps, Plan, Stamped, Steps, ToolCall } from './assistant-steps'

/** Told to the model after a person takes an answer back, so it does not build on what is gone. */
const TAKEN_BACK = '[The edits from this answer were undone]'

const historyIds = (m: UIMessage) => [...new Set(m.parts.flatMap((p) => (isToolUIPart(p) && p.state === 'output-available' && (p.output as { historyId?: string } | null)?.historyId ? [(p.output as { historyId: string }).historyId] : [])))]

interface Props {
  messages: UIMessage[]
  busy: boolean
  /** A question waits for an answer: no answer is taken back until it gets one. */
  waiting: boolean
  setMessages: (update: (list: UIMessage[]) => UIMessage[]) => void
  onAnswer: (approvalId: string, approved: boolean) => void
  /** Offered on a question about an ordinary edit while some may still be let through. */
  allowFor: (part: ToolUIPart) => (() => void) | undefined
  unaskedLeft: number
  preview: boolean
}

export function Messages({ messages, busy, waiting, setMessages, onAnswer, allowFor, unaskedLeft, preview }: Props) {
  const { t, notify } = useWords()
  const qc = useQueryClient()
  const [undone, setUndone] = useState<string[]>([])
  const takeBack = async (m: UIMessage) => {
    try {
      for (const id of historyIds(m).reverse()) await api(`history/${id}/undo`, { json: {} })
      setUndone((u) => [...u, m.id])
      setMessages((list) => [...list, { id: `taken-${m.id}`, role: 'user', parts: [{ type: 'text', text: TAKEN_BACK }] }])
      notify(t('Undone'))
    } catch (e) {
      notify(undoFailure(e, t))
    }
    await refreshAfter(qc)
  }
  return messages.map((m) => {
        if (m.role === 'user' && m.id.startsWith('taken-')) return <p key={m.id} className="text-center text-xs text-ink-soft">{t('This answer\'s changes were undone')}</p>
        // An answer with nothing to show yet (the stream has opened, no text or step has come) takes no room:
        // an empty one would push the "Thinking" line down and the answer back up once it began.
        if (m.role === 'assistant' && !m.parts.some((p) => (p.type === 'text' && p.text) || p.type === 'file' || isToolUIPart(p))) return null
        const ids = m.role === 'assistant' ? historyIds(m) : []
        const finished = m !== messages.at(-1) || !busy
        return (
          <Message key={m.id} from={m.role}>
            <MessageContent className="gap-1.5 group-[.is-assistant]:w-full">
              {groupSteps(m.parts).map((p, i) => {
                if (Array.isArray(p)) return <Steps key={p[0].toolCallId} parts={p} live={!finished} />
                if (p.type === 'text') {
                  if (m.role === 'user') return <p key={i} className="whitespace-pre-wrap">{p.text}</p>
                  // A picture would be fetched by itself and a link can be clicked: either address could carry family data out.
                  return <MessageResponse key={i} isAnimating={!finished} skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>{p.text}</MessageResponse>
                }
                if (p.type === 'file') return <FilePart key={i} url={p.url} mediaType={p.mediaType} filename={p.filename} />
                if (!isToolUIPart(p)) return null
                const name = getToolName(p)
                if (name === 'set_plan') return m.parts.findLast((x) => isToolUIPart(x) && getToolName(x) === 'set_plan') === p ? <Plan key={p.toolCallId} part={p as ToolUIPart} /> : null
                return <ToolCall key={p.toolCallId} part={p as ToolUIPart} preview={preview} onAnswer={(approved) => onAnswer(p.approval!.id, approved)} onAllowEdits={allowFor(p as ToolUIPart)} unasked={unaskedLeft} />
              })}
              {m.role === 'assistant' && finished && <Stamped meta={m.metadata} />}
              {ids.length > 0 && finished && !waiting && !undone.includes(m.id) && (
                <ActionButton action="undo" variant="secondary" size="xs" className="self-start" onClick={() => takeBack(m)}>{t('Undo this answer\'s changes')}</ActionButton>
              )}
            </MessageContent>
          </Message>
        )
  })
}
