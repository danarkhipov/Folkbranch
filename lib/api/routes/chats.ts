// The person's own conversations with the assistant (lib/ops/chats.ts). Signed in on the app's pages only.
import { deleteChat, getChat, listChats, saveChat } from '@/lib/ops/chats'
import { type Route, route } from '../router'

export const chatRoutes: Route[] = [
  route('GET', 'assistant/chats', 'chat.own', 'One’s own conversations with the assistant', ({ actor }) => listChats(actor)),
  route('GET', 'assistant/chats/:id', 'chat.own', 'One of one’s own conversations', ({ actor, params }) => getChat(actor, params.id)),
  route('PUT', 'assistant/chats/:id', 'chat.own', 'Keep a conversation', async ({ actor, params, body }) => saveChat(actor, params.id, await body())),
  route('DELETE', 'assistant/chats/:id', 'chat.own', 'Delete a conversation', ({ actor, params }) => deleteChat(actor, params.id)),
]
