// Conversations this browser still holds go to the archive, and leave the browser only when the archive says it has
// them: none is lost on the way and none arrives twice. The server here is the real one behind a stand-in connection.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { carryChats, forgetChat, holdQuestion, latestChat, loadChats, saveChat, unkeptChats } from '../lib/chat-store'
import { getDb, schema } from '../lib/db'
import { deleteChat, getChat, listChats, saveChat as keep } from '../lib/ops/chats'
import type { Actor } from '../lib/ops/core'

const editor: Actor = { userId: 'u1', name: 'Editor', role: 'editor', personId: null }
beforeAll(() => { getDb().insert(schema.user).values({ id: 'u1', name: 'Editor', email: 'u1@example.org', role: 'editor', createdAt: new Date(), updatedAt: new Date() }).run() })

let line: 'up' | 'down' | 'answer-lost' | 'not-ours' = 'up'
let full = false
const data = new Map<string, string>()
beforeEach(() => {
  line = 'up'; full = false; data.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new DOMException('full', 'QuotaExceededError'); data.set(k, v) },
    removeItem: (k: string) => void data.delete(k),
  })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (line === 'down') throw new TypeError('offline')
    if (line === 'not-ours') return new Response('{"ok":true}')
    const id = decodeURIComponent(url.split('/chats')[1].slice(1))
    const answer = init.method === 'PUT' ? keep(editor, id, JSON.parse(init.body as string))
      : init.method === 'DELETE' ? deleteChat(editor, id) : id ? getChat(editor, id) : listChats(editor)
    if (line === 'answer-lost') throw new TypeError('the line dropped')
    return new Response(JSON.stringify(answer))
  })
})
afterEach(() => vi.unstubAllGlobals())

const chat = (id: string, text: string, at: number) => ({ id, title: text, at, messages: [{ id: `${id}-q`, role: 'user' as const, parts: [{ type: 'text' as const, text }] }] })

describe('carrying conversations from the browser to the archive', () => {
  it('moves what an earlier version left, keeping its copy until the archive has it, and makes no duplicate', async () => {
    data.set('folkbranch-chats:u1', JSON.stringify([chat('old-2', 'Second', 2000), chat('old-1', 'First', 1000)]))
    for (const broken of ['down', 'not-ours'] as const) {
      line = broken
      expect(await carryChats('u1')).toBe(2)
    }
    expect(listChats(editor)).toEqual([])
    // The archive took them, but the answer never came: the copy stays and is sent again.
    line = 'answer-lost'
    expect(await carryChats('u1')).toBe(2)
    line = 'up'
    expect(await carryChats('u1')).toBe(0)
    expect(data.has('folkbranch-chats:u1')).toBe(false)
    expect(listChats(editor)).toEqual([{ id: 'old-2', title: 'Second', at: 2000 }, { id: 'old-1', title: 'First', at: 1000 }])
  })

  it('keeps what it could not send, sends it later, and opens the newest from the archive', async () => {
    line = 'down'
    const messages = chat('new', 'Typed offline', 0).messages
    expect(await saveChat('u1', 'new', messages)).toEqual({ id: 'new', unsaved: {} })
    expect(loadChats('u1').map((c) => c.id)).toEqual(['new'])
    expect(await forgetChat('u1', 'new')).toBe(false)
    expect(loadChats('u1')).toHaveLength(1)
    line = 'up'
    expect((await latestChat('u1'))?.messages).toEqual(messages)
    expect(loadChats('u1')).toEqual([])
    expect(await forgetChat('u1', 'new')).toBe(true)
    expect(listChats(editor).map((c) => c.id)).not.toContain('new')
  })

  it('a save whose connection died in silence is given up, those behind it go on, and nothing is there twice', async () => {
    const real = fetch, limit = AbortSignal.timeout
    let hung = false
    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
      if (hung) return real(url, init)
      hung = true
      void real(url, init)
      return new Promise((_, no) => { init.signal?.addEventListener('abort', () => no(init.signal!.reason)) })
    })
    AbortSignal.timeout = () => limit(50)
    try {
      const [first, second] = await Promise.all([saveChat('u1', 'hung', chat('hung', 'One', 1).messages), saveChat('u1', 'behind', chat('behind', 'Two', 2).messages)])
      expect([first.unsaved, second.unsaved]).toEqual([{}, undefined])
      expect(await carryChats('u1')).toBe(0)
      expect(getChat(editor, 'hung').messages).toHaveLength(1)
      expect(listChats(editor).filter((c) => c.title === 'One')).toHaveLength(1)
      for (const id of ['hung', 'behind']) deleteChat(editor, id)
    } finally { AbortSignal.timeout = limit }
  })

  it('a question whose answer never came is kept, and the answered conversation takes its place', async () => {
    const asked = chat('asked', 'What was her maiden name?', 0).messages
    holdQuestion('u1', 'asked', asked)
    expect(listChats(editor).map((c) => c.id)).not.toContain('asked')
    // The tab was closed; the next visit opens on it.
    expect((await latestChat('u1'))?.messages).toEqual(asked)
    const answered = [...asked, { id: 'asked-a', role: 'assistant' as const, parts: [{ type: 'text' as const, text: 'Petrova.' }] }]
    holdQuestion('u1', 'asked', asked)
    expect(await saveChat('u1', 'asked', answered)).toEqual({ id: 'asked' })
    expect(loadChats('u1')).toEqual([])
    expect((getChat(editor, 'asked') as { messages: unknown[] }).messages).toHaveLength(2)
  })

  it('says when neither the archive nor the browser has it', async () => {
    line = 'down'; full = true
    expect(await saveChat('u1', 'gone', chat('gone', 'x', 0).messages)).toEqual({ id: 'gone', unsaved: { lost: true } })
    expect(unkeptChats()).toBe(1)
    line = 'up'
    expect(await saveChat('u1', 'gone', chat('gone', 'x', 0).messages)).toEqual({ id: 'gone' })
    expect(unkeptChats()).toBe(0)
  })
})

describe('a conversation deleted while others are on their way', () => {
  it('stays deleted', async () => {
    line = 'down'
    data.set('folkbranch-chats:u1', JSON.stringify([chat('first', 'A', 2000), chat('doomed', 'B', 3000)]))
    line = 'up'
    const carried = carryChats('u1')
    const gone = forgetChat('u1', 'doomed')
    await Promise.all([carried, gone])
    expect(listChats(editor).map((c) => c.id)).not.toContain('doomed')
    expect(loadChats('u1')).toEqual([])
  })
})
