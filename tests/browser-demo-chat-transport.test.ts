import { beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { readUIMessageStream, type ChatTransport, type UIMessage, type UIMessageChunk } from 'ai'
import { getDb, schema } from '../lib/db'
import { getGraph } from '../lib/ops/people'
import type { Actor } from '../lib/ops/core'
import { installBrowserDatabase } from '../lib/browser-demo/runtime-db'
import type { DemoCommand } from '../lib/browser-demo/protocol'
import { confirmCreatePerson, denyCreatePerson, proposeCreatePerson } from '../lib/browser-demo/ai-proposals'
import { createBrowserDemoChatTransport } from '../lib/browser-demo/chat-transport'

const actor: Actor = { userId: 'demo', name: 'Demo', role: 'owner', personId: null }
let nextMessage = 0
const user = (text: string): UIMessage => ({ id: `user-${++nextMessage}`, role: 'user', parts: [{ type: 'text', text }] })

function createWorker() {
  const commands: DemoCommand[] = []
  return {
    commands,
    client: {
      async request<T>(command: DemoCommand): Promise<T> {
        commands.push(command)
        if (command.type === 'ai.proposal.propose') return proposeCreatePerson({ proposalId: command.proposalId, proposal: command.proposal }) as T
        if (command.type === 'ai.proposal.confirm') return confirmCreatePerson(actor, { proposalId: command.proposalId, proposal: command.proposal }) as T
        if (command.type === 'ai.proposal.deny') return denyCreatePerson({ proposalId: command.proposalId }) as T
        throw new Error(`Unexpected worker command: ${command.type}`)
      },
    },
  }
}

async function run(transport: ChatTransport<UIMessage>, messages: UIMessage[], chatId = `chat-${randomUUID()}`, abortSignal?: AbortSignal) {
  const stream = await transport.sendMessages({ trigger: 'submit-message', chatId, messageId: undefined, messages, abortSignal })
  let result: UIMessage | undefined
  const lastAssistant = messages.at(-1)?.role === 'assistant' ? structuredClone(messages.at(-1)) : undefined
  for await (const message of readUIMessageStream({ stream: stream as ReadableStream<UIMessageChunk>, message: lastAssistant })) result = message
  if (!result) throw new Error('The SDK stream returned no message')
  return result
}

const tool = (message: UIMessage) => message.parts.find((part) => part.type === 'dynamic-tool') as {
  type: 'dynamic-tool'; toolName: string; toolCallId: string; state: string; input: unknown;
  approval?: { id: string; approved?: boolean; requestReason?: string }
} | undefined

beforeEach(() => {
  installBrowserDatabase(getDb())
  nextMessage = 0
})

describe('browser preview AI ChatTransport', () => {
  it('requires explicit consent and sends only the current text to the injected gateway', async () => {
    const { client, commands } = createWorker()
    const ask = vi.fn(async (question: string, consent: true, signal?: AbortSignal) => { void signal; return { type: 'text' as const, text: `${consent}:${question}` } })
    const denied = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: async () => false })
    await expect(run(denied, [user('private old message'), user('question')])).rejects.toThrow(/consent/i)
    expect(ask).not.toHaveBeenCalled()
    expect(commands).toEqual([])

    const allowed = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: async () => true })
    const answer = await run(allowed, [user('private old message'), user('question')])
    expect(ask).toHaveBeenCalledOnce()
    expect(ask).toHaveBeenCalledWith('question', true, undefined)
    expect(answer.parts).toHaveLength(1)
    expect(answer.parts[0]).toMatchObject({ type: 'text', text: 'true:question', state: 'done' })
    expect(commands).toEqual([])
  })

  it('requests consent separately for each question and does not send after cancellation', async () => {
    const { client } = createWorker()
    const consent = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const ask = vi.fn(async () => ({ type: 'text' as const, text: 'ok' }))
    const transport = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: consent })
    await run(transport, [user('first')])
    await expect(run(transport, [user('second')])).rejects.toThrow(/consent/i)
    expect(consent.mock.calls).toEqual([['first'], ['second']])
    expect(ask).toHaveBeenCalledTimes(1)
    const controller = new AbortController()
    const aborted = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: async () => { controller.abort(); return true } })
    await expect(run(aborted, [user('third')], 'chat-abort', controller.signal)).rejects.toThrow(/abort|cancel/i)
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('presents a durable create-person proposal without writes and denial leaves graph/history unchanged', async () => {
    const { client, commands } = createWorker()
    const ask = vi.fn(async () => ({ type: 'create_person' as const, firstName: 'Canonical', lastName: 'Proposal' }))
    const transport = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: async () => true })
    const chatId = `chat-${randomUUID()}`
    const graphBefore = getGraph(actor)
    const historyBefore = getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()
    const question = user('Add Canonical Proposal')
    const proposed = await run(transport, [question], chatId)
    const part = tool(proposed)!
    expect(part.toolName).toBe('create_person')
    expect(part.state).toBe('approval-requested')
    expect(part.input).toEqual({ type: 'create_person', firstName: 'Canonical', lastName: 'Proposal' })
    expect(part.approval).toMatchObject({ id: part.toolCallId })
    expect(part.approval?.requestReason).toBe('Create person:\nCanonical\nProposal')
    expect(getGraph(actor).persons.map((person) => person.id)).toEqual(graphBefore.persons.map((person) => person.id))
    expect(getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()).toEqual(historyBefore)
    expect(commands).toHaveLength(1)
    expect(commands[0]).toMatchObject({ type: 'ai.proposal.propose', proposalId: part.toolCallId, proposal: part.input })

    const denied = { ...proposed, parts: proposed.parts.map((item) => item === part ? { ...part, state: 'approval-responded', approval: { id: part.toolCallId, approved: false } } : item) } as unknown as UIMessage
    const afterDeny = await run(transport, [question, denied], chatId)
    expect(tool(afterDeny)?.state).toBe('output-denied')
    expect(commands.at(-1)).toEqual({ type: 'ai.proposal.deny', proposalId: part.toolCallId })
    expect(getGraph(actor).persons.map((person) => person.id)).toEqual(graphBefore.persons.map((person) => person.id))
    expect(getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()).toEqual(historyBefore)
    const deniedReplay = await run(transport, [question], chatId)
    expect(tool(deniedReplay)?.state).toBe('output-denied')
    expect(ask).toHaveBeenCalledTimes(2)
  })

  it('confirms only the displayed payload and replays approval idempotently', async () => {
    const { client, commands } = createWorker()
    const ask = vi.fn(async () => ({ type: 'create_person' as const, firstName: 'One', lastName: 'Person' }))
    const transport = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: async () => true })
    const chatId = `chat-${randomUUID()}`
    const question = user('Create One Person')
    const pending = await run(transport, [question], chatId)
    const pendingPart = tool(pending)!

    const graphBeforeMismatch = getGraph(actor)
    const historyBeforeMismatch = getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()
    const changed = { ...pending, parts: pending.parts.map((item) => item === pendingPart ? { ...pendingPart, input: { type: 'create_person', firstName: 'Other', lastName: 'Person' }, state: 'approval-responded', approval: { id: pendingPart.toolCallId, approved: true } } : item) } as unknown as UIMessage
    await expect(run(transport, [question, changed], chatId)).rejects.toThrow(/payload|changed|mismatch/i)
    expect(commands.at(-1)).toEqual({ type: 'ai.proposal.confirm', proposalId: pendingPart.toolCallId, proposal: { type: 'create_person', firstName: 'Other', lastName: 'Person' } })
    expect(getGraph(actor).persons.filter((person) => person.givenName === 'One' && person.surname === 'Person')).toHaveLength(0)
    expect(getGraph(actor).persons.map((person) => person.id)).toEqual(graphBeforeMismatch.persons.map((person) => person.id))
    expect(getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id).sort()).toEqual(historyBeforeMismatch)

    const forgedId = { ...pending, parts: pending.parts.map((item) => item === pendingPart ? { ...pendingPart, state: 'approval-responded', approval: { id: 'different-id', approved: true } } : item) } as unknown as UIMessage
    const commandCountBeforeForgedId = commands.length
    await expect(run(transport, [question, forgedId], chatId)).rejects.toThrow(/approval|proposal/i)
    expect(commands).toHaveLength(commandCountBeforeForgedId)

    const approved = { ...pending, parts: pending.parts.map((item) => item === pendingPart ? { ...pendingPart, state: 'approval-responded', approval: { id: pendingPart.toolCallId, approved: true } } : item) } as unknown as UIMessage
    const beforeHistory = getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id)
    const first = await run(transport, [question, approved], chatId)
    expect(tool(first)?.state).toBe('output-available')
    expect(commands.at(-1)).toMatchObject({ type: 'ai.proposal.confirm', proposalId: pendingPart.toolCallId, proposal: pendingPart.input })
    expect(getGraph(actor).persons.filter((person) => person.givenName === 'One' && person.surname === 'Person')).toHaveLength(1)
    const historyAfterFirst = getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id)
    expect(historyAfterFirst).toHaveLength(beforeHistory.length + 1)

    const replay = await run(transport, [question, approved], chatId)
    expect(tool(replay)?.state).toBe('output-available')
    expect(getGraph(actor).persons.filter((person) => person.givenName === 'One' && person.surname === 'Person')).toHaveLength(1)
    expect(getDb().select({ id: schema.history.id }).from(schema.history).all().map((row) => row.id)).toEqual(historyAfterFirst)
    expect(ask).toHaveBeenCalledOnce()
    expect(first.parts.find((part) => part.type === 'dynamic-tool')).toMatchObject({ state: 'output-available' })
  })

  it('rejects malformed gateway output and cancellation before proposal persistence', async () => {
    const { client, commands } = createWorker()
    const malformed = createBrowserDemoChatTransport({ ask: async () => ({ type: 'create_person', firstName: 'Name', lastName: 'Person', url: 'https://invalid.example' }), worker: client, requestCloudConsent: async () => true })
    await expect(run(malformed, [user('question')])).rejects.toThrow()
    expect(commands).toEqual([])

    const controller = new AbortController()
    const ask = vi.fn(async () => {
      controller.abort()
      return { type: 'create_person' as const, firstName: 'Cancelled', lastName: 'Proposal' }
    })
    const cancelled = createBrowserDemoChatTransport({ ask, worker: client, requestCloudConsent: async () => true })
    await expect(run(cancelled, [user('question')], 'chat-cancelled', controller.signal)).rejects.toThrow(/abort|cancel/i)
    expect(commands).toEqual([])
  })
})
