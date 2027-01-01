import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ActionIcon } from '@/components/ui/action-button'
import { CardRow, CardRowMain } from '@/components/ui/card-row'
import { DialogControl } from '@/components/ui/icon-button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { activeApiTransport } from '@/lib/api-transport'
import { forgetChat, listChats, openSavedChat, type ChatLine, type SavedChat } from '@/lib/chat-store'
import { useDates, useWords } from '@/lib/client'

/** Earlier conversations, newest first. */
export function ChatHistory({ userId, current, onOpen, onForgot }: { userId: string; current: string; onOpen: (c: SavedChat) => void; onForgot: (id: string) => void }) {
  const { t, notify } = useWords()
  const fmt = useDates()
  const [open, setOpen] = useState(false)
  const [chats, setChats] = useState<ChatLine[] | null>(null)
  const list = () => void listChats(userId).then(setChats)
  const show = (o: boolean) => { if (o) list(); setOpen(o) }
  const failed = () => notify(t('That did not work. Check the connection and try again.'))
  const pick = async (id: string) => {
    setOpen(false)
    const chat = await openSavedChat(userId, id)
    if (chat) onOpen(chat)
    else failed()
  }
  const forget = async (id: string) => {
    // The open one is left first, so nothing saves it again behind the deletion.
    onForgot(id)
    if (!(await forgetChat(userId, id))) failed()
    list()
  }
  const where = activeApiTransport() ? t('Conversations are kept in this browser only') : t('Only you can see your conversations with the assistant. They are kept in the archive.')
  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger asChild><Button variant="bar" title={t('Past conversations')} aria-label={t('Past conversations')}><ActionIcon action="history" size={15} /></Button></PopoverTrigger>
      <PopoverContent align="end" className="p-1">
        <p className="px-2 py-1 text-xs text-ink-soft">{chats && !chats.length ? t('No earlier conversations yet') : where}</p>
        <ul className="max-h-80 overflow-y-auto">
          {(chats ?? []).map((c) => (
            <CardRow key={c.id} density="sm" selected={c.id === current} actionsAlways actions={<DialogControl action="delete" label={t('Delete')} onClick={() => void forget(c.id)} />}>
              <CardRowMain onClick={() => void pick(c.id)} title={c.title || t('Untitled')} lines={1} meta={<span className="crow-meta">{fmt.stamp(c.at)}{c.onDevice && ` · ${t('only in this browser')}`}</span>} />
            </CardRow>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
