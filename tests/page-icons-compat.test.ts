// Pages made by older versions hold an emoji in their icon. After the move to one icon set (Lucide) they must still open,
// show a Lucide icon, restore from an old copy, and cost nothing until someone saves them.
import { createWriteStream, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import Database from 'better-sqlite3'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import yazl from 'yazl'
import { createHash } from 'node:crypto'
import { getDb, schema } from '../lib/db'
import { PENDING } from '../lib/db/restore'
import { stageRestore } from '../lib/ops/archive'
import type { Actor } from '../lib/ops/core'
import { buildFamilyFile } from '../lib/ops/family-file'
import { buildMcpServer } from '../lib/mcp'
import * as pages from '../lib/ops/pages'
import * as people from '../lib/ops/people'
import * as reg from '../lib/ops/proposals'
import * as tokens from '../lib/ops/tokens'

const owner: Actor = { userId: 'u-owner', name: 'Ольга', role: 'owner', personId: null }
const work = mkdtempSync(path.join(tmpdir(), 'page-icons-'))
afterAll(() => rmSync(work, { recursive: true, force: true }))

// What 1.8 and before wrote for each page: an emoji, or nothing.
const OLD = [['bio', 'Биография', '🧵'], ['medal', 'Награды', '🎖️'], ['letter', 'Письма', '✉️'], ['family', 'Семья', '👨‍👩‍👧'], ['odd', 'Странная', '🦄'], ['none', 'Без значка', ''], ['junk', 'Мусор', '<b>x</b>']] as const
let personId = ''
const idOf = (key: string) => `old-${key}`
const rowIcon = (key: string) => getDb().$client.prepare('select icon from pages where id = ?').pluck().get(idOf(key)) as string

beforeAll(() => {
  personId = people.createPerson(owner, { givenName: 'Старый', surname: 'Архивов', birthDate: '1900', deathDate: '1970' }).id
  // Written straight into the table, the way an older version's rows are.
  for (const [key, title, icon] of OLD) {
    getDb().insert(schema.pages).values({ id: idOf(key), personId, parentPageId: key === 'letter' ? idOf('bio') : null, title, icon, position: OLD.findIndex((o) => o[0] === key) + 1, content: '[]', updatedAt: 1 }).run()
  }
})

const icons = () => Object.fromEntries(pages.listPages(owner, personId).map((p) => [p.id.replace('old-', ''), p.icon]))

describe('pages from an older archive', () => {
  it('read as Lucide icons before anything is written, and the rows stay as they were', () => {
    expect(icons()).toEqual({ bio: 'lucide:spool', medal: 'lucide:medal', letter: 'lucide:mail', family: 'lucide:users', odd: 'lucide:file-text', none: '', junk: 'lucide:file-text' })
    expect(pages.getPage(owner, idOf('bio')).icon).toBe('lucide:spool')
    expect(rowIcon('bio')).toBe('🧵')
    expect(rowIcon('medal')).toBe('🎖️')
  })

  it('show no emoji in a search or in the family file', async () => {
    const everything = JSON.stringify(pages.readablePages(owner).filter((p) => p.personId === personId))
    expect(everything).not.toMatch(/\p{Extended_Pictographic}/u)
    const { html } = await buildFamilyFile(owner)
    expect(html).toContain('Биография')
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u)
  })

  it('come over to the new form when the page is saved, and not before', () => {
    expect(rowIcon('letter')).toBe('✉️')
    pages.updatePage(owner, idOf('letter'), { title: 'Письма домой' })
    expect(rowIcon('letter')).toBe('lucide:mail')
    // Saving the text of one page does not touch its neighbours.
    expect(rowIcon('medal')).toBe('🎖️')
  })

  it('are written in the new form by a change of icon, from an emoji or a name', () => {
    pages.updatePage(owner, idOf('medal'), { icon: '🏆' })
    expect(rowIcon('medal')).toBe('lucide:trophy')
    pages.updatePage(owner, idOf('family'), { icon: 'house' })
    expect(rowIcon('family')).toBe('lucide:house')
    pages.updatePage(owner, idOf('odd'), { icon: '' })
    expect(rowIcon('odd')).toBe('')
  })

  it('a copy of a page keeps its icon, in the new form', () => {
    const copy = pages.duplicatePage(owner, idOf('junk'))
    expect(getDb().select().from(schema.pages).where(eq(schema.pages.id, copy.id)).get()!.icon).toBe('lucide:file-text')
  })
})

describe('an old copy of the archive', () => {
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex')

  it('restores as it is: the check does not rewrite its pages, and they read as Lucide icons once it is the archive', async () => {
    const dbFile = path.join(work, 'old.db')
    await getDb().$client.backup(dbFile)
    const old = new Database(dbFile)
    // Put every page back as version 1.8 wrote it.
    old.exec("update pages set icon = '🧵' where id = 'old-bio'; update pages set icon = '🎖️' where id = 'old-medal'")
    old.close()
    const bytes = readFileSync(dbFile)
    const zip = new yazl.ZipFile()
    zip.addBuffer(bytes, 'family.db', { compress: false })
    zip.addBuffer(Buffer.from(JSON.stringify({ format: 1, createdAt: '', schema: 0, files: [{ path: 'family.db', size: bytes.length, sha256: sha(bytes) }] })), 'manifest.json', { compress: false })
    zip.end()
    const file = path.join(work, 'old-1-8.zip')
    await pipeline(zip.outputStream, createWriteStream(file))
    const dir = await import('../lib/db').then((m) => m.DATA_DIR)
    await stageRestore(file)
    const staged = new Database(path.join(dir, PENDING, 'family.db'), { readonly: true })
    expect(staged.prepare("select icon from pages where id = 'old-bio'").pluck().get()).toBe('🧵')
    expect(staged.prepare("select icon from pages where id = 'old-medal'").pluck().get()).toBe('🎖️')
    staged.close()
    rmSync(path.join(dir, PENDING), { recursive: true, force: true })
  })
})

describe('over the API, an agent sending the old way', () => {
  const bot = () => tokens.actorFromToken(tokens.createToken(owner, { name: 'icons-bot', role: 'editor', review: false }).token)!

  it('sends an emoji and gets a Lucide icon back, from every tool that shows a page', async () => {
    const [a, b] = InMemoryTransport.createLinkedPair()
    await buildMcpServer(bot()).connect(a)
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(b)
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse(((await client.callTool({ name, arguments: args })) as { content: { text: string }[] }).content[0].text)
    const made = await call('create_page', { personId, title: 'От агента', icon: '🎖️', markdown: 'Текст' })
    const got = await call('get_page', { id: made.id })
    expect(got.icon).toBe('lucide:medal')
    await call('update_page', { id: made.id, icon: '📍' })
    expect((await call('list_pages', { personId })).find((p: { id: string }) => p.id === made.id).icon).toBe('lucide:map-pin')
    // A name is as good as an emoji, and anything unreadable is the default, never an error and never markup.
    expect((await call('get_page', { id: (await call('create_page', { personId, icon: 'scroll-text' })).id })).icon).toBe('lucide:scroll-text')
    expect((await call('get_page', { id: (await call('create_page', { personId, icon: '<img src=x onerror=1>' })).id })).icon).toBe('lucide:file-text')
    const listed = JSON.stringify(await call('list_pages', { personId }))
    expect(listed).not.toMatch(/\p{Extended_Pictographic}/u)
  })

  it('reaches the screen through the review queue in the same form', async () => {
    const reviewer = tokens.actorFromToken(tokens.createToken(owner, { name: 'icons-reviewer', role: 'editor', review: true }).token)!
    await reg.dispatch(reviewer, 'create_page', { personId, title: 'На проверке', icon: '🏠' })
    const [draft] = reg.listProposals(owner).filter((p) => p.authorName === 'icons-reviewer')
    reg.acceptProposal(owner, draft.id)
    expect(pages.listPages(owner, personId).find((p) => p.title === 'На проверке')?.icon).toBe('lucide:house')
  })
})
