// Conversations with the assistant, kept in the archive's database so they outlive a sign-out, a cleared browser and a
// change of device. Every query names the account: nobody is ever answered with another's.
import { createHash } from 'node:crypto'
import { and, desc, eq, sql } from 'drizzle-orm'
import type { UIMessage } from 'ai'
import { z } from 'zod'
import { chatTitle, mergeChat } from '../chat-merge'
import { getDb, schema } from '../db'
import { tell } from './app-config'
import { demoOn } from './changes'
import { type Actor, OpError, requireAccess } from './core'

/** One conversation, and all of an account's: far past what typing makes, so the database cannot be filled by a loop. */
export const CHAT_LIMITS = { oneBytes: 4 * 1024 * 1024, chats: 500, allBytes: 100 * 1024 * 1024 }
/** The public demo, where the whole database is small and anyone may write to it. */
const DEMO_CHAT_LIMITS = { oneBytes: 512 * 1024, chats: 20, allBytes: 2 * 1024 * 1024 }

// Every field the SDK knows of a message and of its parts, and no other is kept. TypeScript refuses this file when the
// SDK gains a field, so nothing the app writes is dropped unnoticed.
type Keys<T> = T extends unknown ? keyof T : never
const MESSAGE_FIELDS: Record<keyof UIMessage, true> = { id: true, role: true, parts: true, metadata: true }
const PART_FIELDS: Record<Keys<UIMessage['parts'][number]>, true> = {
  type: true, id: true, kind: true, state: true, text: true, data: true, title: true, url: true, sourceId: true, citations: true,
  mediaType: true, filename: true, providerReference: true, providerMetadata: true, dynamic: true, toolName: true, toolCallId: true,
  input: true, inputEncoding: true, rawInput: true, output: true, errorText: true, approval: true, preliminary: true,
  providerExecuted: true, callProviderMetadata: true, resultProviderMetadata: true, toolMetadata: true, parts: true,
}
/** The object without fields of anyone's own, in the order they came, so an unchanged conversation reads as unchanged. */
const only = (fields: object) => (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([k]) => Object.hasOwn(fields, k)))

const chatId = z.string().regex(/^[\w.~-]{1,200}$/)
const part = z.looseObject({ type: z.string().max(200) }).transform(only(PART_FIELDS))
const message = z.looseObject({ id: z.string().min(1).max(200), role: z.enum(['system', 'user', 'assistant']), parts: z.array(part) }).transform(only(MESSAGE_FIELDS))
const input = z.object({
  messages: z.array(message).min(1).max(5000),
  dropped: z.array(z.string().max(200)).max(200).default([]),
  /** When a conversation brought over from a browser was last written. */
  at: z.number().int().positive().optional(),
})

const t = schema.assistantChats
const own = (actor: Actor, id: string) => and(eq(t.userId, actor.userId), eq(t.id, id))

export function listChats(actor: Actor) {
  requireAccess(actor, 'chat.own')
  return getDb().select({ id: t.id, title: t.title, at: t.updatedAt }).from(t).where(eq(t.userId, actor.userId)).orderBy(desc(t.updatedAt)).all()
}

export function getChat(actor: Actor, id: string) {
  requireAccess(actor, 'chat.own')
  const row = getDb().select().from(t).where(own(actor, id)).get()
  if (!row) throw new OpError(404, 'not found')
  return { id: row.id, title: row.title, at: row.updatedAt, messages: JSON.parse(row.messages) as UIMessage[] }
}

/**
 * Keeps what a tab holds of a conversation. Answers with the id it is under now (another one when the two have parted,
 * lib/chat-merge.ts) and `held`, the count of the messages sent: every one of them is in the archive.
 * A full account or a conversation too long is refused, and nothing older is dropped to make room.
 */
export function saveChat(actor: Actor, id: string, raw: unknown) {
  requireAccess(actor, 'chat.own')
  const v = input.parse(raw)
  const sent = v.messages as unknown as UIMessage[]
  const first = chatId.parse(id)
  return getDb().transaction(() => {
    const db = getDb()
    let target = first
    for (;;) {
      const row = db.select().from(t).where(own(actor, target)).get()
      const merged = row ? mergeChat(JSON.parse(row.messages) as UIMessage[], sent, new Set(v.dropped)) : { messages: sent }
      if ('conflict' in merged) {
        // The same two conversations part at the same message however often this is sent, so a lost answer makes no copy.
        target = `${first.slice(0, 180)}~${createHash('sha256').update(`${target} ${merged.conflict}`).digest('hex').slice(0, 12)}`
        continue
      }
      const messages = JSON.stringify(merged.messages)
      if (row?.messages === messages) return { id: target, held: sent.length }
      const size = Buffer.byteLength(messages)
      // Not refused because the assistant was switched off meanwhile: the browser may still be carrying older ones here.
      const limits = demoOn() ? DEMO_CHAT_LIMITS : CHAT_LIMITS
      if (size > limits.oneBytes) throw new OpError(413, tell('This conversation has grown too long to be saved in the archive. It stays in this browser: start a new one.'))
      const others = db.select({ n: sql<number>`count(*)`, bytes: sql<number>`coalesce(sum(length(cast(${t.messages} as blob))), 0)` }).from(t).where(and(eq(t.userId, actor.userId), sql`${t.id} <> ${target}`)).get()!
      if ((!row && others.n >= limits.chats) || others.bytes + size > limits.allBytes) throw new OpError(413, tell('Your saved conversations are full. Delete some under Past conversations; until then this one stays in this browser.'))
      const now = Date.now()
      const values = { title: chatTitle(merged.messages), messages, updatedAt: row ? now : Math.min(v.at ?? now, now) }
      if (row) db.update(t).set(values).where(own(actor, target)).run()
      else db.insert(t).values({ ...values, userId: actor.userId, id: target, createdAt: values.updatedAt }).run()
      return { id: target, held: sent.length }
    }
  })
}

export function deleteChat(actor: Actor, id: string) {
  requireAccess(actor, 'chat.own')
  getDb().delete(t).where(own(actor, id)).run()
  return { ok: true }
}
