// The assistant's conversations, as the page keeps and reads them. They live in the archive (lib/ops/chats.ts), so they
// outlive a sign-out, a cleared browser and a change of device. This browser holds only what the archive has not
// confirmed yet (and, from earlier versions, everything), and lets each go once the archive has it. The public demo has
// no server: there the browser's copy is the only one.
import type { UIMessage } from 'ai'
import { activeApiTransport } from './api-transport'
import { chatTitle } from './chat-merge'
import { errorOf } from './http'
import { timeLimit } from './util/time-limit'
import { readStored, removeStored, writeStored } from './util/stored'

export interface SavedChat { id: string; title: string; at: number; messages: UIMessage[]; /** Answers asked for again, not yet told to the archive. */ dropped?: string[] }
export interface ChatLine { id: string; title: string; at: number; /** Not in the archive yet. */ onDevice?: boolean }

const keyOf = (userId: string) => `folkbranch-chats:${userId}`

/** What this browser holds for this account, newest first. */
export function loadChats(userId: string): SavedChat[] {
  try {
    const list = JSON.parse(readStored(keyOf(userId)) ?? '[]')
    return Array.isArray(list) ? list.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages)).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)) : []
  } catch { return [] }
}

function writeChats(userId: string, list: SavedChat[]) {
  if (list.length) return writeStored(keyOf(userId), JSON.stringify(list))
  removeStored(keyOf(userId))
  return true
}

/** Keeps a copy here before anything is sent. False when the browser would not (a full or a closed storage). */
function keepOnDevice(userId: string, chat: SavedChat) {
  return writeChats(userId, [chat, ...loadChats(userId).filter((c) => c.id !== chat.id)])
}

/** `only`: the messages the archive confirmed; a copy that has gone further meanwhile waits for its own turn. */
function dropFromDevice(userId: string, id: string, only?: string) {
  const list = loadChats(userId)
  const rest = list.filter((c) => c.id !== id || (only !== undefined && JSON.stringify(c.messages) !== only))
  if (rest.length !== list.length) writeChats(userId, rest)
}

async function ask<T>(path: string, method = 'GET', json?: unknown): Promise<T> {
  const body = json === undefined ? undefined : JSON.stringify(json)
  // Every save and delete waits for the one before it. One that arrived although nobody heard so is sent again: the archive joins a conversation by its messages.
  const res = await fetch(`/api/v1/assistant/chats${path}`, { method, signal: timeLimit(body), ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body }) })
  if (!res.ok) throw await errorOf(res)
  return res.json() as Promise<T>
}
const at = (id: string) => `/${encodeURIComponent(id)}`

// One at a time, in the order asked: a later save or a delete never overtakes an earlier one.
let queue: Promise<unknown> = Promise.resolve()
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run)
  queue = next.catch(() => {})
  return next
}

/**
 * `id`: where the conversation is now (another one when this tab's and another's have parted). `unsaved`: the archive
 * has not got it; `why` when the archive said why. `lost`: and this browser would not keep it either.
 */
export interface Saved { id: string; unsaved?: { why?: string; lost?: boolean } }

/** Conversations neither the archive nor this browser holds: they are gone with the page. */
const unkept = new Set<string>()
export const unkeptChats = () => unkept.size

function send(userId: string, chat: SavedChat, kept: boolean): Promise<Saved> {
  return inTurn(async () => {
    // Deleted while it waited for its turn, or already confirmed as it is: there is nothing left to send.
    if (kept && !loadChats(userId).some((c) => c.id === chat.id)) return { id: chat.id }
    try {
      const res = await ask<{ id?: unknown; held?: unknown }>(at(chat.id), 'PUT', { messages: chat.messages, dropped: chat.dropped ?? [], at: chat.at })
      // Only the archive's own word that it holds every message lets the copy here go.
      if (typeof res.id !== 'string' || res.held !== chat.messages.length) throw new Error('not confirmed')
      dropFromDevice(userId, chat.id, JSON.stringify(chat.messages))
      unkept.delete(chat.id)
      return { id: res.id }
    } catch (e) {
      const { status, message } = e as { status?: number; message: string }
      if (!kept) unkept.add(chat.id)
      return { id: chat.id, unsaved: { ...(status === 413 ? { why: message } : {}), ...(kept ? {} : { lost: true }) } }
    }
  })
}

const written = (id: string, messages: UIMessage[], dropped: string[]): SavedChat => ({ id, title: chatTitle(messages), at: Date.now(), messages, ...(dropped.length ? { dropped } : {}) })

/** A question just asked is kept here while its answer is on the way: a tab closed meanwhile must not cost it. It is sent with the answer, or at the next visit. */
export const holdQuestion = (userId: string, id: string, messages: UIMessage[], dropped: string[] = []) => { keepOnDevice(userId, written(id, messages, dropped)) }

/** Saves a conversation; an empty one is not kept. */
export async function saveChat(userId: string, id: string, messages: UIMessage[], dropped: string[] = []): Promise<Saved> {
  if (!messages.length) return { id }
  const chat = written(id, messages, dropped)
  const kept = keepOnDevice(userId, chat)
  if (activeApiTransport()) return { id }
  return send(userId, chat, kept)
}

/** Sends what this browser still holds (at sign-in, when the line comes back, before signing out). Answers with how many stay. */
export async function carryChats(userId: string) {
  if (activeApiTransport()) return 0
  // The oldest first, so a full archive takes them in the order they were had.
  for (const chat of loadChats(userId).reverse()) await send(userId, chat, true)
  return loadChats(userId).length
}

/** The past conversations: the archive's, and what waits here. Without the archive's answer, what waits here alone. */
export async function listChats(userId: string): Promise<ChatLine[]> {
  const here = loadChats(userId).map(({ id, title, at }) => ({ id, title, at, onDevice: !activeApiTransport() }))
  if (activeApiTransport()) return here
  const there = await ask<ChatLine[]>('').catch(() => [] as ChatLine[])
  return [...here, ...there.filter((c) => !here.some((h) => h.id === c.id))].sort((a, b) => b.at - a.at)
}

/** One conversation to go on with. What waits here is sent first, so what another device added comes with it. */
export async function openSavedChat(userId: string, id: string): Promise<SavedChat | null> {
  const here = loadChats(userId).find((c) => c.id === id)
  if (activeApiTransport()) return here ?? null
  let wanted = id
  if (here) {
    const sent = await send(userId, here, true)
    if (sent.unsaved) return here
    wanted = sent.id
  }
  return ask<SavedChat>(at(wanted)).catch(() => here ?? null)
}

/** The conversation last written, wherever that was. */
export async function latestChat(userId: string): Promise<SavedChat | null> {
  await carryChats(userId)
  const [newest] = await listChats(userId)
  return newest ? openSavedChat(userId, newest.id) : null
}

/** False when the archive did not answer: the conversation is then still there, and the person is told. */
export async function forgetChat(userId: string, id: string) {
  return inTurn(async () => {
    try {
      if (!activeApiTransport()) await ask(at(id), 'DELETE')
    } catch { return false }
    dropFromDevice(userId, id)
    return true
  })
}
