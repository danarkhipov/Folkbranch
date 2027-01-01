/* eslint-disable @typescript-eslint/no-explicit-any -- tool answers are read as the JSON they are */
// How an agent learns what the app can do: describe_app, called the way agents call it. The assistant for each role, a
// token whose edits apply at once, a token whose edits go to review, and a reader token each get the guide, one topic at a
// time; it changes nothing, queues nothing, and holds nothing from the archive.
import { isRead } from '../lib/access/policy'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { assistantActor } from '../lib/agent/agent'
import { getDb, schema } from '../lib/db'
import { buildMcpServer } from '../lib/mcp'
import { type Actor } from '../lib/ops/core'
import { myProposals } from '../lib/ops/proposals'
import { TOOLS, toolsFor } from '../lib/ops/tools'
import { editor, loadFamily, owner, reader } from './fixture-family'

beforeAll(async () => { await loadFamily() })

const token = (review: boolean): Actor => ({ userId: `token:${review}`, name: 'Агент', role: 'editor', personId: null, tokenId: review ? 't-review' : 't-direct', review })
const readerToken: Actor = { userId: 'token:r', name: 'Читалка', role: 'reader', personId: null, tokenId: 't-reader', review: true }
async function mcp(a: Actor) {
  const [x, y] = InMemoryTransport.createLinkedPair()
  await buildMcpServer(a).connect(y)
  const c = new Client({ name: 'test', version: '1' })
  await c.connect(x)
  return c
}
const ask = async (a: Actor, args: Record<string, unknown> = {}) => {
  const r = (await (await mcp(a)).callTool({ name: 'describe_app', arguments: args })) as { isError?: boolean; content: { text: string }[] }
  return { isError: !!r.isError, text: r.content[0].text, json: r.isError ? null : JSON.parse(r.content[0].text) }
}
const inChat = async (person: Actor, args: Record<string, unknown> = {}) => {
  const actor = assistantActor(person)
  const def = toolsFor(actor, 'assistant').find((t) => t.name === 'describe_app')!
  return def.run(actor, def.input.parse(args)) as Promise<any>
}
const historyLength = () => getDb().select().from(schema.history).all().length

describe('the assistant reads the guide', () => {
  it('for an owner, an editor and a reader alike, one topic at a time', async () => {
    for (const person of [owner, editor, reader]) {
      const genogram = await inChat(person, { topic: 'genogram' })
      expect(genogram.topic).toBe('genogram')
      expect(genogram.text).toMatch(/add_marker/)
      expect(genogram.text).toMatch(/add_tie/)
      expect(genogram.text).toMatch(/cannot send `visibility`/)
      const map = await inChat(person, { topic: 'map' })
      expect(map.text).toMatch(/chronicle_put/)
      expect(map.text).toMatch(/Settings → Map/)
      expect((await inChat(person)).topic).toBe('overview')
    }
  })

  it('is one of the tools the assistant always has, and asks nobody', () => {
    const t = TOOLS.find((x) => x.name === 'describe_app')!
    expect(isRead(t.access)).toBe(true)
    expect(toolsFor(assistantActor(reader), 'assistant').map((x) => x.name)).toContain('describe_app')
  })
})

describe('an agent over MCP reads the guide', () => {
  it('a token that writes at once, a token whose edits go to review and a reader token all get it, and nothing is written or queued', async () => {
    const before = historyLength()
    for (const who of [token(false), token(true), readerToken]) {
      const { tools } = await (await mcp(who)).listTools()
      expect(tools.map((t) => t.name), who.tokenId).toContain('describe_app')
      const a = await ask(who, { topic: 'history' })
      expect(a.isError).toBe(false)
      expect(a.json.title).toBe('History, undo and the review queue')
      expect(a.json.text).toMatch(/pending_review/)
      expect(a.json.text).toMatch(/my_proposals/)
      expect(a.json.topics).toContain('privacy')
    }
    expect(historyLength()).toBe(before)
    expect(myProposals(token(true))).toEqual([])
  })

  it('tells a reader what a reader may not do, and an editor what it may never set', async () => {
    const privacy = (await ask(readerToken, { topic: 'privacy' })).json.text as string
    expect(privacy).toMatch(/Living people are hidden from readers/)
    expect(privacy).toMatch(/never set `visibility`/)
    const limits = (await ask(token(false), { topic: 'limits' })).json.text as string
    expect(limits).toMatch(/Never do/)
    expect(limits).toMatch(/409/)
  })

  it('says in words when the topic is not one of them', async () => {
    const r = await ask(token(false), { topic: 'weather' })
    expect(r.isError).toBe(true)
    expect(r.text).toMatch(/topic must be one of: overview, people/)
  })

  it('is mentioned in the first message every session gets', async () => {
    const c = await mcp(readerToken)
    expect(c.getInstructions()).toMatch(/describe_app/)
  })

  it('holds nothing of the archive: the same text for a reader token as for an editor’s', async () => {
    for (const topic of ['overview', 'map', 'genogram']) {
      const a = (await ask(readerToken, { topic })).json, b = (await ask(token(false), { topic })).json
      expect(a).toEqual(b)
    }
  })
})
