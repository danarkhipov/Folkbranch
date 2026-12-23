import { readUIMessageStream, type ChatTransport, type UIMessage, type UIMessageChunk } from 'ai'
import { BrowserDemoClient } from '../lib/browser-demo/client'
import { createBrowserDemoChatTransport } from '../lib/browser-demo/chat-transport'

declare global {
  interface Window { runBrowserDemoChatTransportFlow: () => Promise<unknown> }
}

async function collect(transport: ChatTransport<UIMessage>, messages: UIMessage[], chatId: string) {
  const stream = await transport.sendMessages({ trigger: 'submit-message', chatId, messageId: undefined, messages, abortSignal: undefined })
  let result: UIMessage | undefined
  const lastAssistant = messages.at(-1)?.role === 'assistant' ? structuredClone(messages.at(-1)) : undefined
  for await (const message of readUIMessageStream({ stream: stream as ReadableStream<UIMessageChunk>, message: lastAssistant })) result = message
  if (!result) throw new Error('The preview transport produced no UI message')
  return result
}

async function openClient() {
  const worker = new Worker('/browser-demo/worker.js', { type: 'module' })
  const client = new BrowserDemoClient(worker)
  await client.request({ type: 'open', seed: 'en' })
  return client
}

window.runBrowserDemoChatTransportFlow = async () => {
  let client = await openClient()
  try {
    const graphBefore = await client.request<{ persons: { id: string; givenName: string; surname: string }[] }>({ type: 'graph' })
    const historyBefore = await client.request<unknown[]>({ type: 'api', method: 'GET', path: 'history?limit=500' })
    const question: UIMessage = { id: `question-${crypto.randomUUID()}`, role: 'user', parts: [{ type: 'text', text: 'Please create Browser Transport Person' }] }
    const chatId = `chat-${crypto.randomUUID()}`
    const askCalls: { question: string; consent: true }[] = []
    const transport = createBrowserDemoChatTransport({
      ask: async (text, consent) => {
        askCalls.push({ question: text, consent })
        return { type: 'create_person', firstName: 'BrowserTransport', lastName: 'WorkerTest' }
      },
      worker: client,
      requestCloudConsent: async () => true,
    })
    const pending = await collect(transport, [question], chatId)
    const pendingPart = pending.parts.find((part) => part.type === 'dynamic-tool') as { type: string; toolName: string; toolCallId: string; state: string; input: unknown; approval?: { id: string; requestReason?: string } } | undefined
    if (!pendingPart || pendingPart.toolName !== 'create_person' || pendingPart.state !== 'approval-requested') throw new Error('Create-person response did not produce an approval request')
    if (JSON.stringify(pendingPart.input) !== JSON.stringify({ type: 'create_person', firstName: 'BrowserTransport', lastName: 'WorkerTest' })) throw new Error('Approval input is not the exact displayed payload')
    if (pendingPart.approval?.id !== pendingPart.toolCallId || pendingPart.approval.requestReason !== 'Create person:\nBrowserTransport\nWorkerTest') throw new Error('Approval ID or displayed exact names did not match')

    const graphAfterProposal = await client.request<{ persons: { id: string }[] }>({ type: 'graph' })
    const historyAfterProposal = await client.request<unknown[]>({ type: 'api', method: 'GET', path: 'history?limit=500' })
    if (graphAfterProposal.persons.length !== graphBefore.persons.length || historyAfterProposal.length !== historyBefore.length) throw new Error('Proposal registration changed the archive before approval')

    const approved: UIMessage = {
      ...pending,
      parts: pending.parts.map((part) => part === pendingPart ? { ...pendingPart, state: 'approval-responded', approval: { id: pendingPart.toolCallId, approved: true } } : part) as UIMessage['parts'],
    }
    const confirmed = await collect(transport, [question, approved], chatId)
    const output = confirmed.parts.find((part) => part.type === 'dynamic-tool') as { state: string; output?: { personId?: string } } | undefined
    if (output?.state !== 'output-available' || !output.output?.personId) throw new Error('Explicit approval did not return a confirmed person')

    const graphAfterConfirm = await client.request<{ persons: { id: string; givenName: string; surname: string }[] }>({ type: 'graph' })
    const historyAfterConfirm = await client.request<unknown[]>({ type: 'api', method: 'GET', path: 'history?limit=500' })
    const matches = graphAfterConfirm.persons.filter((person) => person.givenName === 'BrowserTransport' && person.surname === 'WorkerTest')
    if (matches.length !== 1 || matches[0].id !== output.output.personId || historyAfterConfirm.length !== historyBefore.length + 1) throw new Error('Confirmed result or history was not persisted exactly once')

    client.close()
    client = await openClient()
    const replayTransport = createBrowserDemoChatTransport({
      ask: async () => { throw new Error('Approval replay must not ask the gateway again') },
      worker: client,
      requestCloudConsent: async () => false,
    })
    const replay = await collect(replayTransport, [question, approved], chatId)
    const replayOutput = replay.parts.find((part) => part.type === 'dynamic-tool') as { state: string; output?: { personId?: string } } | undefined
    const graphAfterReplay = await client.request<{ persons: { id: string; givenName: string; surname: string }[] }>({ type: 'graph' })
    const historyAfterReplay = await client.request<unknown[]>({ type: 'api', method: 'GET', path: 'history?limit=500' })
    if (replayOutput?.state !== 'output-available' || replayOutput.output?.personId !== output.output.personId) throw new Error('Durable approval replay returned a different result')
    if (graphAfterReplay.persons.filter((person) => person.givenName === 'BrowserTransport' && person.surname === 'WorkerTest').length !== 1 || historyAfterReplay.length !== historyAfterConfirm.length) throw new Error('Approval replay duplicated a person or history row')
    if (askCalls.length !== 1 || askCalls[0].question !== 'Please create Browser Transport Person' || askCalls[0].consent !== true) throw new Error('The gateway received unexpected data or consent')
    return { graphBeforeCount: graphBefore.persons.length, graphAfterProposalCount: graphAfterProposal.persons.length, historyBeforeCount: historyBefore.length, historyAfterProposalCount: historyAfterProposal.length, personId: output.output.personId, historyAfterConfirmCount: historyAfterConfirm.length, historyAfterReplayCount: historyAfterReplay.length }
  } finally {
    client.close()
  }
}
