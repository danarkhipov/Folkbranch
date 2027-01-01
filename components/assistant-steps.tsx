// What the assistant did on the way to its answer: each step, its plan, a question for permission, and how long it took.
import { useEffect, useState } from 'react'
import { getToolName, isToolUIPart, type ToolUIPart, type UIMessage } from 'ai'
import { Check, ChevronDown, Circle, CircleCheck, CircleX, Copy, Loader2 } from 'lucide-react'
import { Confirmation, ConfirmationAction, ConfirmationActions, ConfirmationRequest } from '@/components/ai-elements/confirmation'
import { Button } from '@/components/ui/button'
import { stepDetail, stepLabel, toolLabel } from '@/lib/agent/labels'
import { stampDetail, stampLine, stampOf } from '@/lib/agent/stamp'
import { subjectOf } from '@/lib/agent/subject'
import { createPersonProposalSchema } from '@/lib/browser-demo/ai-response'
import { useApp, useWords, useT } from '@/lib/client'
import { Notice } from '@/components/ui/notice'
import { personName } from '@/lib/types'
import { copyText } from '@/lib/util/clipboard'
import { Portrait } from './portrait'

/** A long step's progress report, before its answer: the step is still running. */
const preliminary = (p: UIMessage['parts'][number]) => !!(p as { preliminary?: boolean }).preliminary

export function ToolCall({ part, onAnswer, onAllowEdits, unasked = 0, preview = false }: { part: ToolUIPart; onAnswer: (approved: boolean) => void; onAllowEdits?: () => void; unasked?: number; preview?: boolean }) {
  const { t, lang } = useWords()
  const name = getToolName(part)
  const label = toolLabel(name, lang)
  const proposal = preview && name === 'create_person' ? createPersonProposalSchema.safeParse(part.input) : null
  const reason = proposal?.success ? `${t('Add a person')}:\n${proposal.data.firstName}\n${proposal.data.lastName}` : (part.approval as { requestReason?: string } | undefined)?.requestReason
  if (part.state === 'approval-requested') {
    return (
      <Confirmation approval={part.approval as never} state={part.state} className="flex flex-col gap-2">
        <ConfirmationRequest>
          <p className="font-medium">{t('The assistant asks for permission')}</p>
          <p className="mt-1 whitespace-pre-wrap text-ink-soft">{reason || label}</p>
        </ConfirmationRequest>
        <ConfirmationActions className="flex-wrap justify-start">
          <ConfirmationAction className="h-9" onClick={() => onAnswer(true)}>{t('Allow once')}</ConfirmationAction>
          {onAllowEdits && <ConfirmationAction className="h-9" variant="secondary" onClick={onAllowEdits}>{t('Allow without further asking')}</ConfirmationAction>}
          <ConfirmationAction className="h-9" variant="secondary" onClick={() => onAnswer(false)}>{t('Decline')}</ConfirmationAction>
        </ConfirmationActions>
        {onAllowEdits && <p className="text-xs text-ink-soft">{t('Ordinary edits that then go ahead without asking in this conversation: {count}. After them the assistant asks again.').replace('{count}', () => String(unasked))}</p>}
      </Confirmation>
    )
  }
  if (part.state === 'output-denied') return <p className="text-xs text-ink-soft">{t('You declined')}: {label}{reason ? `. ${reason}` : ''}</p>
  const link = part.state === 'output-available' ? (part.output as { link?: string } | null)?.link : undefined
  return (
    <>
      <div className="tool-row" title={t(STATUS[part.state])}>
        <div className="flex items-center gap-1.5">
          {part.state === 'output-available' && !preliminary(part) ? <CircleCheck size={13} className="text-ink-faint" /> : part.state === 'output-error' ? <CircleX size={13} className="text-destructive" /> : <Loader2 size={13} className="animate-spin" />}
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <StepSubject part={part} />
        </div>
      </div>
      {part.state === 'output-error' && <Notice>{part.errorText}</Notice>}
      {link && <InviteLink link={link} />}
    </>
  )
}

/** What the step is about: the person it reads or writes, with a small avatar that opens them on the chart, or how many and how far. */
function StepSubject({ part }: { part: ToolUIPart }) {
  const { byId, focus, t } = useApp()
  const sub = subjectOf(getToolName(part), part.input, part.output)
  const person = sub.total === 1 ? byId.get(sub.ids[0]) : undefined
  const shown = person && !person.hidden ? person : undefined
  const text = stepDetail(sub, (id) => { const q = byId.get(id); return q && !q.hidden ? personName(q) : undefined }, t('of'))
  if (!text) return null
  return (
    <span className="step-subject flex min-w-0 flex-none items-center gap-1 text-ink-soft" data-subject={sub.ids.join(',')} data-progress={sub.done !== undefined ? `${sub.done}/${sub.total}` : undefined}>
      {shown && <Button variant="bare" type="button" className="size-4 flex-none overflow-hidden rounded-full" aria-label={personName(shown)} onClick={() => focus(shown.id)}><Portrait person={shown} /></Button>}
      <span className="min-w-0 truncate">{text}</span>
    </span>
  )
}

/** The assistant's plan as a checklist: only the newest version in an answer is shown. */
export function Plan({ part }: { part: ToolUIPart }) {
  const t = useT()
  const steps = ((part.output ?? part.input) as { steps?: { text: string; done?: boolean }[] } | undefined)?.steps ?? []
  if (!steps.length) return null
  return (
    <div className="rounded-lg border border-border bg-white/70 px-2.5 py-2 text-xs">
      <p className="mb-1 font-medium">{t('Plan')}</p>
      <ol className="flex flex-col gap-1">
        {steps.map((s, i) => <li key={i} className={`flex items-start gap-1.5 ${s.done ? 'text-ink-faint line-through' : ''}`}>{s.done ? <CircleCheck size={13} className="mt-px shrink-0" /> : <Circle size={13} className="mt-px shrink-0 text-ink-faint" />}<span>{s.text}</span></li>)}
      </ol>
    </div>
  )
}

const RUNNING: ToolUIPart['state'][] = ['input-streaming', 'input-available', 'approval-responded']
/** Steps the assistant takes on its own (reading, looking, making an edit it was allowed): shown together, folded. */
const quiet = (p: UIMessage['parts'][number]): p is ToolUIPart => isToolUIPart(p) && getToolName(p) !== 'set_plan' && p.state !== 'approval-requested' && p.state !== 'output-denied'
/** The parts of a message with each run of quiet steps in one group, so they fold together and stay out of the answer. */
export function groupSteps(parts: UIMessage['parts']) {
  const out: (UIMessage['parts'][number] | ToolUIPart[])[] = []
  for (const p of parts) {
    const last = out.at(-1)
    if (quiet(p)) { if (Array.isArray(last)) last.push(p); else out.push([p]) } else out.push(p)
  }
  return out
}
/** When the answer came and how long it took; on a long one the steps and tokens open under it. Nothing for an old message. */
export function Stamped({ meta }: { meta: unknown }) {
  const { t, lang } = useWords()
  const s = stampOf(meta)
  if (!s) return null
  const detail = stampDetail(s, lang, t)
  const line = stampLine(s, lang, t)
  if (!detail) return <p className="answer-stamp text-xs text-ink-faint">{line}</p>
  return (
    <details className="answer-stamp text-xs text-ink-faint">
      <summary className="flex cursor-pointer list-none items-center gap-1">{line}<ChevronDown size={12} className="chev shrink-0" /></summary>
      <p className="mt-0.5">{detail}</p>
    </details>
  )
}

/** Whether the screen already shows the assistant at work: text arriving or a step running. Otherwise it is thinking. */
export function visiblyWorking(m: UIMessage | undefined, status: string) {
  if (status === 'submitted' || !m || m.role !== 'assistant') return false
  const last = m.parts.at(-1)
  if (!last) return false
  // The last text can be complete while the response stream is still closing.
  // Keep its place instead of showing a second thinking line beneath it.
  if (last.type === 'text') return last.text.length > 0
  return isToolUIPart(last) && (RUNNING.includes(last.state) || preliminary(last) || last.state === 'approval-requested')
}

/** Said at once after sending and whenever the model is quiet between steps, with the seconds it has been at it. */
export function Thinking() {
  const t = useT()
  const [s, setS] = useState(0)
  useEffect(() => { const i = setInterval(() => setS((n) => n + 1), 1000); return () => clearInterval(i) }, [])
  return (
    <p role="status" aria-live="polite" className="thinking flex items-center gap-2 text-sm text-ink-soft">
      <span className="thinking-dots" aria-hidden><i /><i /><i /></span>
      <span>{t('Thinking…')}{s >= 3 ? ` ${s} ${t('s')}` : ''}</span>
    </p>
  )
}

/**
 * A run of steps in one quiet line between the answer's sentences, in the order they were taken: the step under way
 * with a spinner, or what was done ("Ищет людей · Читает карточку"). More than one step folds open to the list.
 */
export function Steps({ parts, live }: { parts: ToolUIPart[]; live: boolean }) {
  const { lang } = useWords()
  const current = live ? parts.findLast((p) => RUNNING.includes(p.state) || preliminary(p)) : undefined
  const failed = parts.some((p) => p.state === 'output-error')
  const [open, setOpen] = useState(false)
  // The same step done several times in a row is said once.
  const names = parts.map((p) => stepLabel(getToolName(p), lang)).filter((n, i, all) => n !== all[i - 1])
  const line = current ? `${stepLabel(getToolName(current), lang)}…` : names.join(' · ')
  const now = current ? <StepSubject part={current} /> : null
  const icon = current ? <Loader2 size={13} className="shrink-0 animate-spin" /> : failed ? <CircleX size={13} className="shrink-0 text-destructive" /> : <CircleCheck size={13} className="shrink-0 text-ink-faint" />
  if (parts.length === 1 && !failed) return <p className="tool-steps-line">{icon}<span className="min-w-0 flex-1 truncate">{line}</span>{now}</p>
  return (
    <details className="tool-steps" open={open || failed} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="tool-steps-line">
        {icon}<span className="min-w-0 flex-1 truncate">{line}</span>{now}<ChevronDown size={13} className="chev shrink-0" />
      </summary>
      <div className="flex flex-col gap-0.5 border-l border-border pl-3 ml-1.5 mt-0.5">
        {parts.map((p) => <ToolCall key={p.toolCallId} part={p} onAnswer={() => {}} />)}
      </div>
    </details>
  )
}

const STATUS: Record<ToolUIPart['state'], string> = {
  'input-streaming': 'Preparing', 'input-available': 'Working', 'approval-requested': 'Waiting', 'approval-responded': 'Working',
  'output-available': 'Done', 'output-error': 'Failed', 'output-denied': 'You declined',
}

/** The one thing only the person gets to see. */
function InviteLink({ link }: { link: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const url = `${location.origin}${link}`
  return (
    <div className="flex items-center gap-1 rounded-md border border-border p-1.5 text-xs">
      <span className="min-w-0 flex-1 truncate">{url}</span>
      <Button variant="bar" size="xs" aria-label={t('Copy')} onClick={() => copyText(url).then((ok) => ok && setCopied(true))}>{copied ? <Check size={13} /> : <Copy size={13} />}</Button>
    </div>
  )
}
