/* eslint-disable @typescript-eslint/no-explicit-any -- JSON answers from both transports */
import { createServer } from 'node:http'
import { once } from 'node:events'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { POST } from '../app/api/mcp/route'
import { MARKERS } from '../lib/genogram'
import { assistantActor } from '../lib/agent/agent'
import { setIdentityMarkers } from '../lib/ops/genogram'
import { createPerson, updatePerson } from '../lib/ops/people'
import { createToken } from '../lib/ops/tokens'
import { toolsFor } from '../lib/ops/tools'
import { editor, owner, reader } from './fixture-family'

// In CI call the route directly. For a loopback audit, bind only the requested local port.
const port = Number(process.env.FOLKBRANCH_TEST_MCP_PORT)
const url = 'http://127.0.0.1:' + (port || 3890) + '/api/mcp'
const server = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const response = await POST(new Request(url, { method: 'POST', headers: req.headers as HeadersInit, body: Buffer.concat(chunks) }))
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(await response.text())
})
beforeAll(async () => {
  if (port) {
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
  }
})
afterAll(async () => { if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve())) })

function session(surface: 'assistant' | 'mcp', role: 'editor' | 'reader') {
  const actor = assistantActor(role === 'editor' ? editor : reader)
  const token = surface === 'mcp' ? createToken(owner, { name: role, role, review: false }).token : ''
  return async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    if (!token) {
      const t = toolsFor(actor, surface).find((t) => t.name === name)
      if (!t) throw new Error('tool unavailable')
      return t.run(actor, t.input.parse(args))
    }
    const req = new Request(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
    const response = await (port ? fetch(req) : POST(req))
    const { result, error } = await response.json()
    if (error || result.isError) throw new Error(error?.message ?? result.content[0].text)
    const text = result.content[0].text
    return text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text
  }
}

describe.each(['assistant', 'mcp'] as const)('%s release data', (surface) => {
  let call: ReturnType<typeof session>, read: ReturnType<typeof session>, id: string, other: string
  beforeAll(() => {
    call = session(surface, 'editor')
    read = session(surface, 'reader')
    id = createPerson(owner, { givenName: 'Липа', surname: surface, deathDate: '1950' }).id
    other = createPerson(owner, { givenName: 'Ива', surname: surface, birthDate: '1991' }).id
  })
  it('keeps structured facts and sources, masks private participants and refuses reader writes', async () => {
    const people = [{ personId: other, role: 'Свидетель', name: 'Ива' }]
    const fields = { 'Часть': '12' }
    const { factId } = await call('add_fact', { personId: id, fact: { kind: 'Воинская служба', fields, people } })
    await call('update_fact', { personId: id, factId, patch: { fields: { ...fields, 'Звание': 'рядовой' } } })
    const source = { title: 'Опись', record: '24', date: '1910', transcription: 'Запись' }
    const { sourceId } = await call('add_source', { personId: id, ...source, reliability: 'original' })
    await call('update_source', { personId: id, sourceId, patch: { record: '25' } })
    const { person } = await call('get_person', { id })
    expect(person.facts).toMatchObject([{ people, fields: { 'Часть': '12', 'Звание': 'рядовой' } }])
    expect(person.sources).toMatchObject([{ ...source, id: sourceId, record: '25', reliability: 'original' }])
    const [sourceEdit] = await call('get_history')
    await call('undo', { historyId: sourceEdit.id })
    expect((await call('get_person', { id })).person.sources).toMatchObject([{ ...source, id: sourceId }])
    await expect(read('remove_fact', { personId: id, factId })).rejects.toThrow()
    expect((await read('get_person', { id })).person.facts[0].people).toEqual([{ personId: null, name: '', role: 'Свидетель' }])
  })
  it('keeps sensitive markers out of card, history and GEDCOM while preserving ordinary markers', async () => {
    const health = MARKERS.filter((m) => m.category === 'health').at(-1)!
    updatePerson(owner, id, { markers: [
      { id: 'secret', kind: 'diabetes', note: 'private-note', visibility: 'readers' },
      { id: 'last', kind: health.id, note: 'private-note' },
      { id: 'family', kind: 'favorite', note: 'private-note' },
    ] })
    setIdentityMarkers(owner, true)
    const catalogue = await call('list_markers')
    setIdentityMarkers(owner, false)
    expect(JSON.stringify(catalogue).length).toBeLessThan(60_000)
    const kinds = catalogue.map((m: any) => m.id)
    expect(kinds).toEqual(expect.arrayContaining(MARKERS.map((m) => m.id)))
    await call('add_marker', { personId: id, marker: { kind: 'strong-ties' } })
    expect((await call('get_person', { id })).person.markers).toMatchObject([{ kind: 'strong-ties' }])
    expect((await read('get_person', { id })).person.markers).toMatchObject([{ kind: 'strong-ties' }])
    expect(JSON.stringify(await call('get_history'))).not.toMatch(/диабет|diabetes/i)
    const file = await call('export_gedcom', { hideLiving: false, version: '7.0' })
    expect(file).toContain('2 VERS 7.0')
    expect(file).toContain('TYPE strong-ties')
    expect(file).not.toMatch(/private-note|diabetes/i)
    expect((await call('preview_gedcom', { text: file })).persons).toBeGreaterThan(0)
  })
  it('reads new blocks, page hierarchy and page history, then undoes the edit', async () => {
    const parent = await call('create_page', { personId: id, title: 'Книга' })
    const content = ['toggleListItem', 'codeBlock'].map((type) => ({ type, content: [{ type: 'text', text: type + ' body', styles: {} }] }))
    const page = await call('create_page', { personId: id, parentPageId: parent.id, title: 'Глава', icon: 'scroll-text', content })
    const saved = await call('get_page', { id: page.id, raw: true })
    expect(saved).toMatchObject({ parentPageId: parent.id, icon: 'lucide:scroll-text', content })
    for (const b of content) expect(saved.markdown).toContain(b.content[0].text)
    await call('update_page', { id: page.id, title: 'Изменено', baseUpdatedAt: saved.updatedAt })
    const [entry] = await call('get_history')
    expect(entry.pageId).toBe(page.id)
    await call('undo', { historyId: entry.id })
    expect((await call('get_page', { id: page.id })).title).toBe('Глава')
  })
  it('reads back groups, ties and saved positions', async () => {
    await call('update_person', { id, patch: { tags: ['Род'] } })
    const tie = await call('add_tie', { aId: id, bId: other, kind: 'patronage', direction: 'forward' })
    await call('update_tie', { id: tie.id, note: 'Ремесло' })
    expect(await call('get_person', { id })).toMatchObject({ person: { tags: ['Род'] }, ties: [{ note: 'Ремесло' }] })
    const view = await call('create_view', { name: 'Род', scope: 'all' })
    await call('set_card_position', { personId: id, viewId: view.id, x: 53 })
    expect((await call('list_views')).find((v: any) => v.id === view.id).pins[id]).toBe(53)
  })
})
