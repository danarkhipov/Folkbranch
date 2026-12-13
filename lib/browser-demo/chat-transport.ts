import { getToolName, isToolUIPart, type ChatTransport, type UIMessage, type UIMessageChunk } from 'ai'
import { z } from 'zod'
import type { BrowserDemoClient } from './client'
import { createPersonProposalSchema, demoAiResponseSchema, type CreatePersonProposal, type DemoAiResponse } from './ai-response'

const textLimit = 2_000
const workerProposalSchema = z.object({
  proposalId: z.string().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  proposal: createPersonProposalSchema,
  status: z.enum(['pending', 'accepted', 'denied']),
  personId: z.string().nullable(),
  createdAt: z.number().int().safe().nonnegative(),
  decidedAt: z.number().int().safe().nonnegative().nullable(),
}).strict().superRefine((value, context) => {
  const validDecision = value.status === 'pending'
    ? value.personId === null && value.decidedAt === null
    : value.status === 'accepted'
      ? typeof value.personId === 'string' && value.personId.length > 0 && value.decidedAt !== null
      : value.personId === null && value.decidedAt !== null
  if (!validDecision) context.addIssue({ code: 'custom', message: 'Invalid proposal decision state' })
})

type WorkerClient = Pick<BrowserDemoClient, 'request'>
type Ask = (question: string, consent: true, signal?: AbortSignal) => Promise<unknown>
export type BrowserDemoAssistant = { ask: Ask; worker: WorkerClient }
type Options = {
  ask: Ask
  worker: WorkerClient
  /** Ask for explicit consent for this particular prompt before any cloud request. */
  requestCloudConsent: (question: string) => Promise<boolean>
}

const toolPartSchema = z.object({
  toolCallId: z.string().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  input: createPersonProposalSchema,
  approval: z.object({ id: z.string(), approved: z.boolean() }).passthrough(),
}).passthrough()

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new DOMException('Request was cancelled', 'AbortError')
}

async function proposalId(chatId: string, messageId: string, signal?: AbortSignal) {
  abortIfNeeded(signal)
  const input = new TextEncoder().encode(`${chatId}\0${messageId}`)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input))
  abortIfNeeded(signal)
  return `proposal_${Array.from(digest.slice(0, 24), (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

function stream(chunks: UIMessageChunk[]): ReadableStream<UIMessageChunk> {
  return new ReadableStream({ start(controller) {
    for (const chunk of chunks) controller.enqueue(chunk)
    controller.close()
  } })
}

function textChunks(text: string): UIMessageChunk[] {
  const id = `text_${crypto.randomUUID()}`
  return [
    { type: 'start' },
    { type: 'text-start', id },
    { type: 'text-delta', id, delta: text },
    { type: 'text-end', id },
    { type: 'finish' },
  ]
}

function proposalChunks(proposal: CreatePersonProposal, id: string): UIMessageChunk[] {
  return [
    { type: 'start' },
    { type: 'tool-input-available', toolCallId: id, toolName: 'create_person', input: proposal, dynamic: true },
    { type: 'tool-approval-request', approvalId: id, toolCallId: id, reason: `Create person:\n${proposal.firstName}\n${proposal.lastName}` },
    { type: 'finish' },
  ]
}

function approvalReplyChunks(toolCallId: string, result: unknown, approved: boolean): UIMessageChunk[] {
  if (!approved) return [{ type: 'start' }, { type: 'tool-output-denied', toolCallId }, { type: 'finish' }]
  return [{ type: 'start' }, { type: 'tool-output-available', toolCallId, output: result }, { type: 'finish' }]
}

function currentApproval(messages: UIMessage[]) {
  const last = messages.at(-1)
  if (last?.role !== 'assistant') return undefined
  const responded = last.parts.filter((part) => isToolUIPart(part) && part.state === 'approval-responded')
  if (!responded.length) return undefined
  if (responded.length !== 1) throw new Error('Unsupported approval response; no local change was made.')
  const part = responded[0]
  if (getToolName(part) !== 'create_person') throw new Error('Unsupported approval response; no local change was made.')
  const parsed = toolPartSchema.safeParse(part)
  if (!parsed.success || parsed.data.approval.id !== parsed.data.toolCallId) throw new Error('Approval does not match the proposal that was shown; no local change was made.')
  return { id: parsed.data.toolCallId, proposal: parsed.data.input, approved: parsed.data.approval.approved }
}

function questionFrom(messages: UIMessage[]) {
  const last = messages.at(-1)
  if (last?.role !== 'user') throw new Error('A new question is required.')
  if (last.parts.some((part) => part.type !== 'text')) throw new Error('The preview assistant accepts text only; files and other content were not sent.')
  const text = last.parts.map((part) => part.type === 'text' ? part.text : '').join('').trim()
  if (!text || text.length > textLimit) throw new Error(`Question must contain 1 to ${textLimit} characters.`)
  return text
}

/** Local ChatTransport foundation: no fetch, model configuration, archive context, files, or provider SDK. */
export function createBrowserDemoChatTransport({ ask, worker, requestCloudConsent }: Options): ChatTransport<UIMessage> {
  return {
    async sendMessages({ messages, chatId, abortSignal }) {
      abortIfNeeded(abortSignal)
      const approval = currentApproval(messages)
      if (approval) {
        if (approval.approved) {
          const result = await worker.request({ type: 'ai.proposal.confirm', proposalId: approval.id, proposal: approval.proposal })
          abortIfNeeded(abortSignal)
          const parsed = workerProposalSchema.safeParse(result)
          if (!parsed.success || parsed.data.proposalId !== approval.id || parsed.data.status !== 'accepted' || parsed.data.proposal.firstName !== approval.proposal.firstName || parsed.data.proposal.lastName !== approval.proposal.lastName || !parsed.data.personId) {
            throw new Error('The local proposal could not be confirmed safely.')
          }
          return stream(approvalReplyChunks(approval.id, { personId: parsed.data.personId, proposalId: parsed.data.proposalId }, true))
        }
        await worker.request({ type: 'ai.proposal.deny', proposalId: approval.id })
        abortIfNeeded(abortSignal)
        return stream(approvalReplyChunks(approval.id, undefined, false))
      }

      const question = questionFrom(messages)
      let consent = false
      try { consent = await requestCloudConsent(question) === true } catch { /* consent is fail-closed */ }
      if (!consent) throw new Error('Explicit cloud consent is required before sending a question.')
      abortIfNeeded(abortSignal)
      const raw = await ask(question, true, abortSignal)
      abortIfNeeded(abortSignal)
      const answer = demoAiResponseSchema.parse(raw) as DemoAiResponse
      if (answer.type === 'text') return stream(textChunks(answer.text))

      const userMessage = messages.at(-1)!
      const id = await proposalId(chatId, userMessage.id, abortSignal)
      const result = await worker.request({ type: 'ai.proposal.propose', proposalId: id, proposal: answer })
      abortIfNeeded(abortSignal)
      const stored = workerProposalSchema.safeParse(result)
      if (!stored.success || stored.data.proposalId !== id || stored.data.proposal.firstName !== answer.firstName || stored.data.proposal.lastName !== answer.lastName) {
        throw new Error('The local proposal does not match the displayed response.')
      }
      if (stored.data.status === 'pending') return stream(proposalChunks(stored.data.proposal, id))
      if (stored.data.status === 'denied') return stream([...proposalChunks(stored.data.proposal, id).slice(0, 2), { type: 'tool-output-denied', toolCallId: id }, { type: 'finish' }])
      if (!stored.data.personId) throw new Error('The previously accepted proposal has no recorded person.')
      return stream([...proposalChunks(stored.data.proposal, id).slice(0, 2), { type: 'tool-output-available', toolCallId: id, output: { personId: stored.data.personId, proposalId: id } }, { type: 'finish' }])
    },
    async reconnectToStream() { return null },
  }
}
