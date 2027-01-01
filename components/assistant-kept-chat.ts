// The open conversation and where it is kept: what this browser holds shows at once, the archive's latest follows, and
// every change is sent. Nothing a person typed is let go until the archive has said it holds it (lib/chat-store.ts).
import { useEffect, useRef, useState } from 'react'
import type { UIMessage } from 'ai'
import { holdQuestion, latestChat, saveChat, type Saved, type SavedChat } from '@/lib/chat-store'

interface Props {
  userId: string
  /** What this browser held when the panel opened: the chat started from it. */
  last: SavedChat | null
  messages: UIMessage[]
  busy: boolean
  setMessages: (messages: UIMessage[]) => void
  /** A conversation read back is about to be shown. */
  onRead: (messages: UIMessage[]) => void
}

export function useKeptChat({ userId, last, messages, busy, setMessages, onRead }: Props) {
  const [chatId, setChatId] = useState(() => last?.id ?? crypto.randomUUID())
  /** What the open conversation looked like when it was last read or saved: only a change is sent. */
  const kept = useRef(JSON.stringify(last?.messages ?? []))
  const dropped = useRef<string[]>([])
  const openId = useRef(chatId)
  useEffect(() => { openId.current = chatId }, [chatId])
  const [unsaved, setUnsaved] = useState<Saved['unsaved']>()
  const open = (c: SavedChat) => {
    onRead(c.messages)
    kept.current = JSON.stringify(c.messages)
    dropped.current = c.dropped ?? []
    setUnsaved(undefined)
    setChatId(c.id)
    setMessages(c.messages)
  }
  useEffect(() => {
    if (busy && messages.at(-1)?.role === 'user') holdQuestion(userId, chatId, messages, dropped.current)
    if (busy || !messages.length) return
    const now = JSON.stringify(messages)
    if (now === kept.current) return
    kept.current = now
    void saveChat(userId, chatId, messages, dropped.current).then((saved) => {
      if (openId.current !== chatId) return
      setUnsaved(saved.unsaved)
      if (!saved.unsaved) dropped.current = []
      // Another tab or device had gone its own way with this one: it goes on under its new name here.
      if (saved.id !== chatId) setChatId(saved.id)
    })
  }, [messages, busy, chatId, userId])
  // The last conversation from the archive, unless this one has been written in meanwhile.
  const moved = useRef(false)
  useEffect(() => { if (busy || JSON.stringify(messages) !== JSON.stringify(last?.messages ?? [])) moved.current = true }, [messages, busy, last])
  useEffect(() => {
    let gone = false
    void latestChat(userId).then((chat) => { if (chat && !gone && !moved.current) open(chat) })
    return () => { gone = true }
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    chatId,
    /** Set while the archive has not got the conversation. */
    unsaved,
    /** A conversation the person picked: the archive's latest no longer takes its place. */
    choose: (c: SavedChat) => { moved.current = true; open(c) },
    startAnew: () => {
      moved.current = true
      dropped.current = []
      setUnsaved(undefined)
      setChatId(crypto.randomUUID())
    },
    /** The last answer is asked for again: the archive is told to let the old one go. */
    retrying: () => {
      const answer = messages.at(-1)
      if (answer?.role === 'assistant') dropped.current.push(answer.id)
    },
  }
}
