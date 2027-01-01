// Conversations with the assistant are kept in the archive for the one account they belong to: nobody else reads them,
// two tabs writing one of them lose nothing, a full account is told and keeps what it had, and a copy of the archive
// brings them back. Invented people only.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import type { UIMessage } from 'ai'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chatRoutes } from '../lib/api/routes/chats'
import { admit } from '../lib/api/route-primitives'
import { DATA_DIR, getDb, openAt, schema } from '../lib/db'
import { migrateWithCopy } from '../lib/db/safe-migrate'
import { setSetting } from '../lib/ops/app-config'
import { applyPendingRestore, PENDING } from '../lib/db/restore'
import { archiveStream, stageRestore } from '../lib/ops/archive'
import { CHAT_LIMITS, deleteChat, getChat, listChats, saveChat } from '../lib/ops/chats'
import type { Actor } from '../lib/ops/core'
import { removeUser } from '../lib/ops/settings'

const owner: Actor = { userId: 'u-owner', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'u-editor', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'u-reader', name: 'Reader', role: 'reader', personId: null }
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'chats-'))

beforeAll(() => {
  for (const u of [owner, editor, reader]) getDb().insert(schema.user).values({ id: u.userId, name: u.name, email: `${u.userId}@example.org`, role: u.role, createdAt: new Date(), updatedAt: new Date() }).run()
})
afterAll(() => fs.rmSync(work, { recursive: true, force: true }))

const ask = (id: string, text: string): UIMessage => ({ id, role: 'user', parts: [{ type: 'text', text }] })
const say = (id: string, text: string, ...parts: UIMessage['parts']): UIMessage => ({ id, role: 'assistant', parts: [{ type: 'text', text }, ...parts] })
const step = (state: string, approved?: boolean) => ({ type: 'tool-add_person', toolCallId: 't1', state, input: { name: 'Anna' }, ...(approved === undefined ? {} : { approval: { id: 'a1', approved } }), ...(state === 'output-available' ? { output: { ok: true } } : {}) }) as UIMessage['parts'][number]
const texts = (actor: Actor, id: string) => getChat(actor, id).messages.map((m) => m.id)
const start = [ask('q1', 'Who was Anna?'), say('a1', 'A teacher.')]

describe('a conversation belongs to one account', () => {
  it('is kept, listed newest first and read back by that account alone', () => {
    expect(saveChat(editor, 'c1', { messages: start })).toEqual({ id: 'c1', held: 2 })
    saveChat(editor, 'c0', { messages: [ask('q0', 'Older one')], at: 1000 })
    expect(listChats(editor)).toEqual([{ id: 'c1', title: 'Who was Anna?', at: expect.any(Number) }, { id: 'c0', title: 'Older one', at: 1000 }])
    expect(getChat(editor, 'c1').messages).toEqual(start)
    for (const other of [owner, reader]) {
      expect(listChats(other)).toEqual([])
      expect(() => getChat(other, 'c1')).toThrow('not found')
      deleteChat(other, 'c1')
    }
    // The same name in another account is another conversation.
    saveChat(owner, 'c1', { messages: [ask('o1', 'Mine')] })
    expect(texts(editor, 'c1')).toEqual(['q1', 'a1'])
    expect(texts(owner, 'c1')).toEqual(['o1'])
  })

  it('is closed to tokens, links, the assistant itself and a link that asks for a story', () => {
    const others: Actor[] = [
      { ...owner, tokenId: 't', review: false, trustBulk: true },
      { ...reader, userId: 'guest:g', guest: { viewId: null, only: null } },
      { ...owner, assistant: true },
      { ...reader, link: true } as Actor,
    ]
    for (const actor of others) for (const r of chatRoutes) expect(() => admit(actor, r), `${r.method} ${r.path}`).toThrow()
    for (const r of chatRoutes) expect(() => admit(reader, r)).not.toThrow()
  })

  it('goes with the account when its access is removed', () => {
    saveChat(reader, 'r1', { messages: start })
    removeUser(owner, reader.userId)
    expect(getDb().$client.prepare("select count(*) as n from assistant_chats where user_id = 'u-reader'").get()).toEqual({ n: 0 })
  })
})

describe('two tabs or devices on one conversation', () => {
  it('takes what goes further, and nothing from a tab that is behind', () => {
    saveChat(editor, 'c2', { messages: [...start, ask('q2', 'Add Anna'), say('a2', 'Adding', step('approval-requested'))] })
    const done = [...start, ask('q2', 'Add Anna'), say('a2', 'Adding', step('output-available', true), { type: 'text', text: 'Done.' })]
    saveChat(editor, 'c2', { messages: done })
    expect(saveChat(editor, 'c2', { messages: start })).toEqual({ id: 'c2', held: 2 })
    expect(saveChat(editor, 'c2', { messages: [...start, ask('q2', 'Add Anna'), say('a2', 'Adding', step('approval-requested'))] }).id).toBe('c2')
    expect(getChat(editor, 'c2').messages).toEqual(done)
  })

  it('keeps both when each went its own way, and sending again makes no third', () => {
    saveChat(editor, 'c3', { messages: start })
    saveChat(editor, 'c3', { messages: [...start, ask('p1', 'From the phone'), say('p2', 'Yes')] })
    const laptop = [...start, ask('l1', 'From the laptop'), say('l2', 'No')]
    const parted = saveChat(editor, 'c3', { messages: laptop })
    expect(parted.id).not.toBe('c3')
    expect(saveChat(editor, 'c3', { messages: laptop })).toEqual(parted)
    expect(saveChat(editor, parted.id, { messages: [...laptop, ask('l3', 'More')] }).id).toBe(parted.id)
    expect(texts(editor, 'c3')).toEqual(['q1', 'a1', 'p1', 'p2'])
    expect(texts(editor, parted.id)).toEqual(['q1', 'a1', 'l1', 'l2', 'l3'])
    expect(listChats(editor).filter((c) => c.id.startsWith('c3'))).toHaveLength(2)
  })

  it('keeps a yes in one place and a no in another as two', () => {
    const asked = [ask('q2', 'Add Anna'), say('a2', 'Adding', step('approval-requested'))]
    saveChat(editor, 'c4', { messages: asked })
    saveChat(editor, 'c4', { messages: [asked[0], say('a2', 'Adding', step('output-available', true))] })
    const no = saveChat(editor, 'c4', { messages: [asked[0], say('a2', 'Adding', step('output-denied', false))] })
    expect(no.id).not.toBe('c4')
    expect(getChat(editor, 'c4').messages[1].parts[1]).toMatchObject({ approval: { approved: true } })
    expect(getChat(editor, no.id).messages[1].parts[1]).toMatchObject({ approval: { approved: false } })
  })

  it('replaces the answer a person asked for again', () => {
    saveChat(editor, 'c5', { messages: [ask('q1', 'Who?'), say('bad', 'Half an ans')] })
    expect(saveChat(editor, 'c5', { messages: [ask('q1', 'Who?'), say('good', 'Anna.')], dropped: ['bad'] }).id).toBe('c5')
    expect(texts(editor, 'c5')).toEqual(['q1', 'good'])
  })
})

describe('limits', () => {
  const was = { ...CHAT_LIMITS }
  afterAll(() => Object.assign(CHAT_LIMITS, was))

  it('refuse what does not fit and keep everything already there', () => {
    const before = listChats(editor)
    Object.assign(CHAT_LIMITS, { chats: before.length })
    expect(() => saveChat(editor, 'one-more', { messages: start })).toThrow(expect.objectContaining({ status: 413 }))
    // A conversation already there still grows.
    expect(saveChat(editor, 'c1', { messages: [...start, ask('q9', 'And?')] }).id).toBe('c1')
    Object.assign(CHAT_LIMITS, was, { oneBytes: 200 })
    expect(() => saveChat(editor, 'c1', { messages: [...start, ask('q9', 'And?'), say('a9', 'x'.repeat(500))] })).toThrow(expect.objectContaining({ status: 413 }))
    Object.assign(CHAT_LIMITS, was, { allBytes: 300 })
    expect(() => saveChat(editor, 'huge', { messages: start })).toThrow(expect.objectContaining({ status: 413 }))
    expect(listChats(editor).map((c) => c.id).sort()).toEqual(before.map((c) => c.id).sort())
    expect(texts(editor, 'c1')).toEqual(['q1', 'a1', 'q9'])
  })

  it('a person deletes their own', () => {
    deleteChat(editor, 'c0')
    expect(listChats(editor).map((c) => c.id)).not.toContain('c0')
  })
})

describe('what a conversation may hold', () => {
  afterAll(() => { delete process.env.FOLKBRANCH_DEMO })

  it('keeps every field the app writes, as it was, and no field of anyone’s own', () => {
    const written = { id: 'f1', role: 'assistant', metadata: { at: 1, ms: 2, unasked: 1, deleting: ['t1'] }, parts: [
      { type: 'step-start' },
      { type: 'reasoning', text: 'thinking', state: 'done', providerMetadata: { a: { signature: 's' } } },
      { type: 'text', text: 'Done.', state: 'done' },
      { type: 'file', mediaType: 'image/png', filename: 'a.png', url: 'data:,' },
      { type: 'tool-add_person', toolCallId: 't1', state: 'output-available', input: { any: 'shape' }, output: { ok: true }, approval: { id: 'a1', approved: true, reason: 'r' }, callProviderMetadata: { x: {} }, preliminary: false, providerExecuted: false, title: 'Add' },
      { type: 'data-files', id: 'd1', data: [{ id: 'x' }] },
      { type: 'source-url', sourceId: 's1', url: 'https://example.org', title: 'x' },
    ] }
    saveChat(editor, 'f', { messages: [written] })
    expect(getChat(editor, 'f').messages).toEqual([written])
    const at = listChats(editor).find((c) => c.id === 'f')!.at
    saveChat(editor, 'f', { messages: [written] })
    expect(listChats(editor).find((c) => c.id === 'f')!.at).toBe(at)
    saveChat(editor, 'g', { messages: [{ ...written, payload: 'x'.repeat(1000), parts: [{ type: 'text', text: 'hi', payload: 'x'.repeat(1000) }] }], extra: 'x' })
    expect(getChat(editor, 'g').messages).toEqual([{ id: 'f1', role: 'assistant', metadata: written.metadata, parts: [{ type: 'text', text: 'hi' }] }])
    deleteChat(editor, 'f')
    deleteChat(editor, 'g')
  })

  it('is kept after the owner switches the assistant off: the browser may still be carrying older ones', () => {
    setSetting('assistantEnabled', '0')
    setSetting('assistantForReaders', '0')
    expect(saveChat(editor, 'late', { messages: start })).toEqual({ id: 'late', held: 2 })
    deleteChat(editor, 'late')
  })

  it('is small in the public demo, so one visitor cannot fill the database', () => {
    const long = (n: number) => ({ messages: [ask('q', 'x'.repeat(n))] })
    saveChat(owner, 'before', long(2_000_000))
    process.env.FOLKBRANCH_DEMO = '1'
    expect(() => saveChat(owner, 'demo-long', long(600_000))).toThrow(expect.objectContaining({ status: 413 }))
    deleteChat(owner, 'before')
    saveChat(owner, 'one', long(400_000))
    saveChat(owner, 'two', long(400_000))
    saveChat(owner, 'three', long(400_000))
    saveChat(owner, 'four', long(400_000))
    expect(() => saveChat(owner, 'five', long(500_000))).toThrow(expect.objectContaining({ status: 413 }))
    for (const id of ['one', 'two', 'three', 'four']) deleteChat(owner, id)
    const room = 20 - listChats(owner).length
    for (let i = 0; i < room; i++) saveChat(owner, `n${i}`, long(10))
    expect(() => saveChat(owner, 'one-too-many', long(10))).toThrow(expect.objectContaining({ status: 413 }))
    for (let i = 0; i < room; i++) deleteChat(owner, `n${i}`)
  })
})

describe('in a copy of the archive and across versions', () => {
  it('goes into the full copy and comes back with a restore', async () => {
    const file = path.join(work, 'copy.zip')
    const { stream } = await archiveStream(owner)
    await pipeline(stream, fs.createWriteStream(file))
    const kept = getChat(editor, 'c1')
    deleteChat(editor, 'c1')
    await stageRestore(file)
    applyPendingRestore(DATA_DIR)
    const restored = new Database(path.join(DATA_DIR, 'family.db'), { readonly: true })
    expect(restored.prepare("select messages from assistant_chats where user_id = 'u-editor' and id = 'c1'").pluck().get()).toBe(JSON.stringify(kept.messages))
    restored.close()
    expect(fs.existsSync(path.join(DATA_DIR, PENDING))).toBe(false)
  })

  it('leaves the data folder open to 1.12.0 and back again, opened as each version opens it', () => {
    const older = path.join(work, 'drizzle-1.12')
    fs.cpSync(path.resolve('drizzle'), older, { recursive: true })
    const journal = path.join(older, 'meta/_journal.json')
    const list = JSON.parse(fs.readFileSync(journal, 'utf8'))
    list.entries = list.entries.filter((e: { tag: string }) => e.tag < '0024')
    fs.writeFileSync(journal, JSON.stringify(list))
    /** What a version does with a data folder at its start: its own migrations, with a copy first when some are due. */
    const openAs = (dir: string, folder: string) => {
      const sqlite = new Database(path.join(dir, 'family.db'))
      migrateWithCopy(sqlite, drizzle(sqlite), dir, folder)
      return sqlite
    }
    const copies = (dir: string) => fs.existsSync(path.join(dir, 'backups')) ? fs.readdirSync(path.join(dir, 'backups')).filter((n) => n.startsWith('before-migration-')) : []
    const chats = (sqlite: Database.Database) => sqlite.prepare('select id, messages from assistant_chats order by id').all()

    // Back from this version to 1.12.0: nothing is due, nothing is copied, the table and its rows stay.
    saveChat(editor, 'kept', { messages: start })
    const dir = path.join(work, 'rolled-back')
    fs.mkdirSync(path.join(dir, 'media'), { recursive: true })
    getDb().$client.prepare('vacuum into ?').run(path.join(dir, 'family.db'))
    const old = openAs(dir, older)
    const rows = chats(old)
    expect(rows.length).toBeGreaterThan(0)
    old.close()
    expect(copies(dir)).toEqual([])
    const again = openAt(dir)
    expect(chats(again.$client)).toEqual(rows)
    again.$client.close()

    // An archive 1.12.0 made gets the table from this version, with a copy of how it was.
    const made = path.join(work, 'made-by-1.12')
    fs.mkdirSync(path.join(made, 'media'), { recursive: true })
    const first = openAs(made, older)
    expect(() => chats(first)).toThrow('no such table')
    first.close()
    const now = openAt(made)
    expect(chats(now.$client)).toEqual([])
    now.$client.close()
    expect(copies(made)).toHaveLength(1)
  })
})
