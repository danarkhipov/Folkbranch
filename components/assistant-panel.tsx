'use client'
import { may } from '@/lib/access/policy'
import { useEffect, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DefaultChatTransport, getToolName, isToolUIPart, lastAssistantMessageIsCompleteWithApprovalResponses, type ToolUIPart, type UIMessage } from 'ai'
import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Conversation, ConversationContent, ConversationScrollButton } from '@/components/ai-elements/conversation'
import type { PromptInputMessage } from '@/components/ai-elements/prompt-input'
import { PanelEdge } from './panel-size'
import { assistantAside } from './assistant-dock'
import { Composer, readPick } from './assistant-composer'
import { ChatHistory } from './assistant-history'
import { useKeptChat } from './assistant-kept-chat'
import { Messages } from './assistant-messages'
import { Thinking, visiblyWorking } from './assistant-steps'
import { changesData, isOrdinaryEdit } from '@/lib/agent/labels'
import { api, useApp, useFocusId, refreshAfter } from '@/lib/client'
import { setChartLayers } from '@/lib/chart-layers'
import { setLayers } from '@/lib/map/map-layers'
import { loadChats } from '@/lib/chat-store'
import type { Scope } from '@/lib/graph/select'
import { createBrowserDemoChatTransport, type BrowserDemoAssistant } from '@/lib/browser-demo/chat-transport'
import { Button } from '@/components/ui/button'
import { qk } from '@/lib/query-keys'
import { errorMessage } from '@/lib/http'
import { PanelHeader } from '@/components/ui/panel'

/** The server's words when it has them; never a raw response. */
function plainError(e: Error, t: (k: string) => string) {
  try { const said = JSON.parse(e.message); if (said?.plain && typeof said.error === 'string') return said.error } catch {}
  if (!e.message || e.message.startsWith('{') || e.message === 'The assistant could not answer. Try again.') return t('The assistant could not answer.')
  return e.message
}

export default function AssistantPanel({ open, width, dock, onWidth, onClose, onPath, onDirection, onBranch, browserAssistant }: { open: boolean; width: number; dock: number; onWidth: (w: number) => void; onClose: () => void; onPath: (path: string[]) => void; onDirection: (rootsBelow: boolean) => void; onBranch: (id: string, scope: Scope) => void; browserAssistant?: BrowserDemoAssistant }) {
  const { t, focus, notify, me, confirm } = useApp()
  const focusId = useFocusId()
  const qc = useQueryClient()
  const router = useRouter()
  const trust = useRef(false)
  const [trusted, setTrusted] = useState(false)
  const focused = useRef(focusId)
  focused.current = focusId
  // Which of the owner's services and models answers: empty is the owner's default.
  const [pick, setPick] = useState(() => (may(me, 'ai.manage') ? readPick(me.id) : null))
  const picked = useRef(pick)
  useEffect(() => { picked.current = pick }, [pick])
  const [transport] = useState(() => browserAssistant
    ? createBrowserDemoChatTransport({ ...browserAssistant, requestCloudConsent: (question) => confirm(t('Send this message to a cloud AI service?'), t('Send'), question) })
    : new DefaultChatTransport({ api: '/api/agent', body: () => ({ trustWrites: trust.current, focusId: focused.current, ...(picked.current ? { choice: picked.current } : {}) }) }))
  // The conversation survives a reload: the last one opens again, and earlier ones are under History.
  const [last] = useState(() => loadChats(me.id)[0] ?? null)
  const { messages, sendMessage, status, stop, error, regenerate, addToolApprovalResponse, setMessages, clearError } = useChat({ transport, messages: last?.messages ?? [], sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses })
  const busy = status === 'submitted' || status === 'streaming'
  // In the public demo the copy has a few messages to spend: say how many are left. The banner is how a screen knows it is the demo.
  const [demo] = useState(() => !!document.querySelector('[data-demo-banner]'))
  const { data: left, refetch: recount } = useQuery({ queryKey: qk.demoAi, queryFn: () => api<{ left: number }>('demo/ai'), enabled: demo, retry: false })
  useEffect(() => { if (demo && (status === 'ready' || status === 'error')) recount() }, [demo, status, recount])
  // The copy has no messages left: the box says so instead of offering a retry that cannot work.
  const capped = demo && left?.left === 0
  const capText = error ? plainError(error, t) : t('Assistant messages left in this demo: {count}').replace('{count}', () => '0')
  const pending = messages.at(-1)?.parts.filter((p): p is ToolUIPart => isToolUIPart(p) && p.state === 'approval-requested') ?? []

  // What a finished tool means for the screen behind the chat. What a reopened conversation did to the screen
  // (opening a person, showing a branch) is not done again.
  const seen = (list: UIMessage[]) => new Set(list.flatMap((m) => m.parts.flatMap((p) => (isToolUIPart(p) ? [p.toolCallId] : []))))
  const applied = useRef<Set<string>>(null as never)
  applied.current ??= seen(last?.messages ?? [])
  const chat = useKeptChat({ userId: me.id, last, messages, busy, setMessages, onRead: (list) => { for (const id of seen(list)) applied.current.add(id) } })
  useEffect(() => {
    for (const m of messages) {
      for (const p of m.parts) {
        if (!isToolUIPart(p) || p.state !== 'output-available' || applied.current.has(p.toolCallId)) continue
        applied.current.add(p.toolCallId)
        const name = getToolName(p)
        const out = p.output as Record<string, any>
        if (changesData(name)) void refreshAfter(qc)
        if (name === 'update_settings') router.refresh()
        if (name === 'focus_person') focus(out.id)
        if (name === 'show_branch') onBranch(out.id, out.scope)
        if (name === 'show_path') onPath(out.path)
        if (name === 'set_chart_direction') onDirection(out.rootsBelow)
        if (name === 'set_chart_layers') setChartLayers(out)
        if (name === 'set_map_layers') setLayers(out)
      }
    }
  }, [messages]) // eslint-disable-line react-hooks/exhaustive-deps

  // The server counts them (lib/agent/unasked.ts); an answer says how many are left.
  const answered = messages.findLast((m) => m.role === 'assistant')?.metadata as { unasked?: unknown; deleting?: string[] } | undefined
  const unaskedLeft = Number(answered?.unasked) || 0
  // An edit that would delete something is asked about by itself, as a deletion is.
  const isEdit = (p: Parameters<typeof getToolName>[0]) => isOrdinaryEdit(getToolName(p)) && !answered?.deleting?.includes(p.toolCallId)
  const allowEdits = () => {
    trust.current = true
    setTrusted(true)
    for (const p of pending) if (isEdit(p)) addToolApprovalResponse({ id: p.approval!.id, approved: true })
  }
  const forgetEdits = () => {
    trust.current = false
    setTrusted(false)
  }
  const restart = () => {
    stop()
    chat.startAnew()
    setMessages([])
    clearError()
    forgetEdits()
  }
  /** Files go to the server first, so a conversation carries only their addresses. */
  const submit = async ({ text, files }: PromptInputMessage) => {
    if (!text.trim() && !files.length) return
    if (browserAssistant && files.length) throw new Error('The preview assistant accepts text only.')
    try {
      const uploaded = await Promise.all(files.map(async (f) => {
        const form = new FormData()
        form.set('file', await (await fetch(f.url)).blob(), f.filename ?? 'file')
        const res = await fetch('/api/agent/files', { method: 'POST', body: form })
        if (!res.ok) throw new Error(await errorMessage(res))
        const att = await res.json()
        return { type: 'file' as const, mediaType: f.mediaType ?? 'application/octet-stream', filename: att.name as string, url: att.url as string }
      }))
      await sendMessage({ text: text.trim() || t('Have a look at this file'), files: uploaded })
    } catch (e) {
      notify(`${t('Could not upload the file')}: ${(e as Error).message}`)
      throw e
    }
  }
  const allowFor = (p: ToolUIPart) => (!browserAssistant && isEdit(p) && !trusted && unaskedLeft > 0 ? allowEdits : undefined)

  return (
    <aside aria-label={t('Assistant')} {...assistantAside(open, width, dock)}>
      <PanelEdge width={dock || width} onWidth={onWidth} />
      <PanelHeader size="bar" level={2} title={t('Assistant')} onClose={onClose}>
        <ChatHistory userId={me.id} current={chat.chatId} onOpen={(c) => { stop(); clearError(); forgetEdits(); chat.choose(c) }} onForgot={(id) => { if (id === chat.chatId) restart() }} />
        {messages.length > 0 && <Button variant="bar" aria-label={t('New conversation')} onClick={restart}><Plus size={15} /> <span className="new-chat-label">{t('New conversation')}</span></Button>}
      </PanelHeader>
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="gap-3 p-3">
          <Messages messages={messages} busy={busy} waiting={pending.length > 0} setMessages={setMessages} onAnswer={(id, approved) => addToolApprovalResponse({ id, approved })} allowFor={allowFor} unaskedLeft={unaskedLeft} preview={!!browserAssistant} />
          {busy && !visiblyWorking(messages.at(-1), status) && <Thinking />}
          {error && (
            <div role="alert" className="text-xs text-destructive">
              {plainError(error, t)} {!capped && <Button variant="link" onClick={() => { chat.retrying(); void regenerate() }}>{t('Try again')}</Button>}
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {!messages.length && (
        <div className="flex flex-col items-center gap-2 px-3 pb-2 text-center">
          <h3 className="font-serif text-base font-medium">{t('Ask about the family')}</h3>
          <div className="flex flex-wrap justify-center gap-1.5">
            {['Who is the eldest in the family?', 'What is missing from the archive?', 'Who was born before 1900?'].map((q) => <Button key={q} variant="pill" size="xs" onClick={() => sendMessage({ text: t(q) })}>{t(q)}</Button>)}
          </div>
        </div>
      )}
      {chat.unsaved && (
        <p role="status" className="border-t border-border px-3 py-1 text-xs text-destructive">
          {chat.unsaved.why ?? (chat.unsaved.lost ? t('This conversation could not be saved: copy what you need before you close the page.') : t('This conversation is not in the archive yet. It stays in this browser and is sent later.'))}
        </p>
      )}
      {trusted && unaskedLeft > 0 && (
        <p className="flex items-center gap-2 border-t border-border px-3 py-1 text-xs text-ink-soft">
          <span className="flex-1">{t('Ordinary edits left without asking: {count}').replace('{count}', () => String(unaskedLeft))}</span>
          <Button variant="link" onClick={forgetEdits}>{t('Ask again')}</Button>
        </p>
      )}
      {demo && left && <p className="px-3 pt-1 text-xs text-ink-soft" data-demo-left>{t('Assistant messages left in this demo: {count}').replace('{count}', () => String(left.left))}</p>}
      <Composer userId={me.id} status={status} waiting={pending.length > 0} capped={capped} capText={capText} textOnly={!!browserAssistant} pick={pick} onPick={setPick} onSubmit={submit} onStop={stop} onError={notify} />
    </aside>
  )
}
