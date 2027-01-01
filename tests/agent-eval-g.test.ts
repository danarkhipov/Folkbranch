/* eslint-disable @typescript-eslint/no-explicit-any -- tool answers are read as the JSON they are */
// What the genogram, the map and pages added, done the way agents do it: the assistant for a person, an editor token
// over MCP, a token whose edits go to review, and a reader. Each write is said in words before it runs, lands in the
// history, comes back with one undo, and never opens to readers what a person kept from them.
import { ruleOf } from '../lib/access/policy'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeAll, describe, expect, it } from 'vitest'
import { assistantActor } from '../lib/agent/agent'
import { getDb, schema } from '../lib/db'
import { buildMcpServer } from '../lib/mcp'
import { getSwitches } from '../lib/ops/chronicle'
import { type Actor } from '../lib/ops/core'
import { setIdentityMarkers } from '../lib/ops/genogram'
import { createPage, listPages } from '../lib/ops/pages'
import { getGraph, updatePerson } from '../lib/ops/people'
import { savePlace } from '../lib/ops/places'
import { dispatch, myProposals } from '../lib/ops/proposals'
import { TOOLS, toolsFor } from '../lib/ops/tools'
import { editor, loadFamily, owner, reader } from './fixture-family'

let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })

const token = (review: boolean, id = review ? 't-review' : 't-direct'): Actor => ({ userId: `token:${id}`, name: 'Агент', role: 'editor', personId: null, tokenId: id, review })
const readerToken: Actor = { userId: 'token:r', name: 'Читалка', role: 'reader', personId: null, tokenId: 't-reader', review: true }
const tool = (name: string) => TOOLS.find((t) => t.name === name)!
/** As the assistant would call it, for this person: validated input, the person's own view of the archive. */
async function call(person: Actor, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const actor = assistantActor(person)
  const def = toolsFor(actor, 'assistant').find((t) => t.name === name)
  if (!def) throw new Error(`no tool ${name} for ${person.role}`)
  return def.run(actor, def.input.parse(args))
}
/** As a token calls it: the tool's own run, with its schema. */
const run = (a: Actor, name: string, args: Record<string, unknown> = {}) => Promise.resolve().then(() => tool(name).run(a, tool(name).input.parse(args))) as Promise<any>
/** What the person is asked before it runs. */
const asked = (person: Actor, name: string, args: Record<string, unknown>) => tool(name).describe!(assistantActor(person), tool(name).input.parse(args))
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>'
const lastEntry = () => getDb().select().from(schema.history).all().at(-1)!
const writes = ['update_marker', 'create_marker_kind', 'update_marker_kind', 'delete_marker_kind', 'set_tie_kind_hidden', 'duplicate_page']

async function mcp(a: Actor) {
  const [x, y] = InMemoryTransport.createLinkedPair()
  await buildMcpServer(a).connect(y)
  const c = new Client({ name: 'test', version: '1' })
  await c.connect(x)
  return c
}
const answer = (r: unknown) => (r as { content: { text: string }[] }).content[0].text
const markersOf = (id: string) => getGraph(owner).persons.find((p) => p.id === id)!.markers ?? []

describe('who is offered the new tools', () => {
  it('editors and their tokens, over MCP and in the chat; a reader is offered none and is refused if it calls one', async () => {
    for (const name of writes) {
      expect(toolsFor(assistantActor(editor), 'assistant').map((t) => t.name), name).toContain(name)
      expect(toolsFor(token(false), 'mcp').map((t) => t.name), name).toContain(name)
      expect(toolsFor(readerToken, 'mcp').map((t) => t.name), name).not.toContain(name)
      expect(toolsFor(assistantActor(reader), 'assistant').map((t) => t.name), name).not.toContain(name)
      await expect(dispatch(reader, name, {}), name).rejects.toMatchObject({ status: 403 })
    }
    expect(toolsFor(readerToken, 'mcp').map((t) => t.name)).toContain('list_chronicle')
    expect(ruleOf(tool('delete_marker_kind').access).risk).toBe('danger')
    for (const name of writes.filter((n) => n !== 'delete_marker_kind')) expect(ruleOf(tool(name).access).risk, name).toBe('write')
  })
})

describe('a marker on a card', () => {
  it('update_marker changes years and a note, keeps its kind and who sees it, says so in words, and one undo takes it back', async () => {
    updatePerson(owner, f.nikolai.id, { markers: [{ id: 'm-head', kind: 'patriarch', from: '1890', note: 'Старший', visibility: 'editors' }] })
    const args = { personId: f.nikolai.id, markerId: 'm-head', to: '1925', note: 'Глава рода' }
    expect(asked(editor, 'update_marker', args)).toMatch(/^Николай Соколов \(1860 – 1930\): Патриарх, 1890–1925, Глава рода$/)
    expect(await call(editor, 'update_marker', args)).toMatchObject({ id: f.nikolai.id, markerId: 'm-head' })
    expect(markersOf(f.nikolai.id)).toEqual([{ id: 'm-head', kind: 'patriarch', from: '1890', to: '1925', note: 'Глава рода', visibility: 'editors' }])
    const entry = lastEntry()
    expect(entry.actorName).toMatch(/→ Егор$/)
    await call(editor, 'undo', { historyId: entry.id })
    expect(markersOf(f.nikolai.id)[0]).toMatchObject({ from: '1890', note: 'Старший' })
    expect(markersOf(f.nikolai.id)[0].to).toBeUndefined()
    // "" clears a field.
    await call(editor, 'update_marker', { personId: f.nikolai.id, markerId: 'm-head', note: '' })
    expect(markersOf(f.nikolai.id)[0].note).toBeUndefined()
  })

  it('cannot set who sees a marker or change its kind, refuses an empty change and a marker that is not there', async () => {
    const input = tool('update_marker').input
    expect(() => input.parse({ personId: f.nikolai.id, markerId: 'm-head', visibility: 'readers' })).toThrow()
    expect(() => input.parse({ personId: f.nikolai.id, markerId: 'm-head', kind: 'alcohol-misuse' })).toThrow()
    await expect(dispatch(token(false), 'update_marker', { personId: f.nikolai.id, markerId: 'm-head', visibility: 'readers' })).rejects.toThrow()
    await expect(call(editor, 'update_marker', { personId: f.nikolai.id, markerId: 'm-head' })).rejects.toMatchObject({ status: 400 })
    await expect(call(editor, 'update_marker', { personId: f.nikolai.id, markerId: 'nope', note: 'x' })).rejects.toMatchObject({ status: 404 })
  })

  it('a token whose edits go to review queues the change in words; the card is untouched until a person accepts', async () => {
    const t = token(true)
    expect(await run(t, 'update_marker', { personId: f.nikolai.id, markerId: 'm-head', from: '1880' })).toMatchObject({ status: 'pending_review' })
    expect(markersOf(f.nikolai.id)[0].from).toBe('1890')
    expect(myProposals(t).at(-1)!.ops.at(-1)).toMatchObject({ op: 'update_marker', text: expect.stringMatching(/^Николай Соколов .*: Патриарх$/), details: ['1880–'] })
  })

  it('over MCP an editor token changes a marker, and a reader token never receives a sensitive one', async () => {
    updatePerson(owner, f.ivan.id, { markers: [{ id: 'm-drink', kind: 'alcohol-misuse', from: '1930' }, { id: 'm-smith', kind: 'patriarch' }] })
    const editorClient = await mcp(token(false))
    const r = (await editorClient.callTool({ name: 'update_marker', arguments: { personId: f.ivan.id, markerId: 'm-smith', note: 'Кузнец' } })) as { isError?: boolean }
    expect(r.isError).toBeFalsy()
    expect(markersOf(f.ivan.id).find((m) => m.id === 'm-smith')!.note).toBe('Кузнец')
    const readerClient = await mcp(readerToken)
    const seen = answer(await readerClient.callTool({ name: 'get_person', arguments: { id: f.ivan.id } }))
    expect(seen).toContain('m-smith')
    expect(seen).not.toContain('alcohol-misuse')
    expect(seen).not.toContain('m-drink')
  })
})

describe("the archive's own marker kinds", () => {
  let own = ''
  it('an agent creates one: it is sensitive, said so before it runs, readers are not told of it, and it is undone like any change', async () => {
    const args = { label: 'Пасечник', description: 'Держал пасеку', category: 'achievements', icon: 'flower-2', color: 'moss' }
    expect(asked(editor, 'create_marker_kind', args)).toMatch(/^Значок генограммы: Пасечник, .+, Держал пасеку, Скрыт от читателей$/)
    own = (await call(editor, 'create_marker_kind', args)).id
    expect(own).toMatch(/^custom:/)
    const listed = (await call(editor, 'list_markers')).find((k: any) => k.id === own)
    expect(listed).toMatchObject({ label: 'Пасечник', category: 'achievements', sensitive: true, own: true, icon: 'flower-2', color: 'moss' })
    expect((await call(reader, 'list_markers')).map((k: any) => k.id)).not.toContain(own)
    await call(editor, 'add_marker', { personId: f.maria.id, marker: { kind: own } })
    expect(JSON.stringify(await call(reader, 'get_person', { id: f.maria.id }))).not.toContain(own)
    // The schema a model gets has no way to make it visible to readers.
    expect(() => tool('create_marker_kind').input.parse({ label: 'X', sensitive: false })).toThrow()
    expect(() => tool('update_marker_kind').input.parse({ id: own, sensitive: false })).toThrow()
    // A picture is allowed in the schema; whether it is a picture is decided when the change is prepared (below).
    expect(() => tool('create_marker_kind').input.parse({ label: 'X', image: PNG })).not.toThrow()
  })

  it('an agent sets an uploaded picture: checked by the screen\'s rules, said without its bytes, in the history, undone, queued for a review token', async () => {
    const hasImage = async () => (await call(editor, 'list_markers')).find((k: any) => k.id === own).hasImage
    expect(await hasImage()).toBeFalsy()
    // Said before it runs: what it is and how big, never the data.
    const said = asked(editor, 'update_marker_kind', { id: own, image: PNG })
    expect(said).toMatch(/PNG, 1 KB/)
    expect(said).not.toContain('base64')
    await call(editor, 'update_marker_kind', { id: own, image: PNG })
    expect(await hasImage()).toBe(true)
    expect(getDb().select().from(schema.markerKinds).all().find((k) => k.id === own)!.image).toBe(PNG)
    expect(lastEntry().summary).toContain('Пасечник')
    await call(editor, 'undo', { historyId: lastEntry().id })
    expect(await hasImage()).toBeFalsy()
    // Bare base64 with its type, SVG without anything that acts, and taking the picture away again.
    await call(editor, 'update_marker_kind', { id: own, image: Buffer.from(SVG).toString('base64'), imageType: 'image/svg+xml' })
    expect(getDb().select().from(schema.markerKinds).all().find((k) => k.id === own)!.image).toBe(`data:image/svg+xml;base64,${Buffer.from(SVG).toString('base64')}`)
    await call(editor, 'update_marker_kind', { id: own, image: null })
    expect(await hasImage()).toBeFalsy()
    // Refused with the screen's own reasons.
    const scripted = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle r="4"/></svg>`
    await expect(call(editor, 'update_marker_kind', { id: own, image: `data:image/svg+xml;base64,${Buffer.from(scripted).toString('base64')}` })).rejects.toMatchObject({ status: 400 })
    await expect(call(editor, 'update_marker_kind', { id: own, image: PNG.replace('image/png', 'image/gif') })).rejects.toMatchObject({ status: 400 })
    await expect(call(editor, 'update_marker_kind', { id: own, image: 'AAAA' })).rejects.toMatchObject({ status: 400 })
    await expect(call(editor, 'update_marker_kind', { id: own, image: 'data:image/png;base64,' + Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.alloc(70_000)]).toString('base64') })).rejects.toThrow()
    expect(await hasImage()).toBeFalsy()
    // A token over MCP: a direct one applies, a review one waits for a person and changes nothing meanwhile.
    expect(await run(token(true), 'update_marker_kind', { id: own, image: PNG })).toMatchObject({ status: 'pending_review' })
    expect(await hasImage()).toBeFalsy()
    const client = await mcp(token(false))
    const r = (await client.callTool({ name: 'update_marker_kind', arguments: { id: own, image: PNG } })) as { isError?: boolean }
    expect(r.isError).toBeFalsy()
    expect(await hasImage()).toBe(true)
    const bad = (await client.callTool({ name: 'update_marker_kind', arguments: { id: own, image: scripted } })) as { isError?: boolean }
    expect(bad.isError).toBe(true)
    // A new kind can come with its picture; a reader's tools have no way to.
    const made = await call(editor, 'create_marker_kind', { label: 'С картинкой', image: PNG })
    expect((await call(editor, 'list_markers')).find((k: any) => k.id === made.id).hasImage).toBe(true)
    await call(editor, 'delete_marker_kind', { id: made.id })
    await call(editor, 'update_marker_kind', { id: own, image: null })
  })

  it('update_marker_kind changes words, icon and colour, checks them, and hides any kind from the picker; a catalogue kind only hides', async () => {
    await call(editor, 'update_marker_kind', { id: own, label: 'Пчеловод', color: 'amber', icon: 'hexagon' })
    expect((await call(editor, 'list_markers')).find((k: any) => k.id === own)).toMatchObject({ label: 'Пчеловод', color: 'amber', icon: 'hexagon', sensitive: true })
    await expect(call(editor, 'update_marker_kind', { id: own, icon: 'no-such-icon' })).rejects.toThrow(/unknown icon/)
    await expect(call(editor, 'update_marker_kind', { id: own, category: 'nonsense' })).rejects.toMatchObject({ status: 400 })
    await expect(call(editor, 'update_marker_kind', { id: 'custom:none', label: 'X' })).rejects.toMatchObject({ status: 404 })
    await expect(call(editor, 'update_marker_kind', { id: 'patriarch', label: 'Вождь' })).rejects.toMatchObject({ status: 400 })
    expect(asked(editor, 'update_marker_kind', { id: 'patriarch', hidden: true })).toMatch(/^Значок генограммы: \S+, Пропадает из списка при добавлении$/)
    await call(editor, 'update_marker_kind', { id: 'patriarch', hidden: true })
    expect((await call(editor, 'list_markers')).find((k: any) => k.id === 'patriarch').hidden).toBe(true)
    await call(editor, 'undo', { historyId: lastEntry().id })
    expect((await call(editor, 'list_markers')).find((k: any) => k.id === 'patriarch').hidden).toBeUndefined()
  })

  it('delete_marker_kind says how many cards lose the marker, queues for a review token, and one undo brings the kind and the markers back', async () => {
    await call(editor, 'add_marker', { personId: f.varvara.id, marker: { kind: own } })
    expect(asked(editor, 'delete_marker_kind', { id: own })).toBe('Удалить: Значок генограммы «Пчеловод», Значок пропадёт с карточек: 2')
    expect(await run(token(true), 'delete_marker_kind', { id: own })).toMatchObject({ status: 'pending_review' })
    expect((await call(editor, 'list_markers')).map((k: any) => k.id)).toContain(own)
    expect(await call(editor, 'delete_marker_kind', { id: own })).toEqual({ cards: 2 })
    expect(markersOf(f.maria.id).some((m) => m.kind === own)).toBe(false)
    await call(editor, 'undo', { historyId: lastEntry().id })
    expect(markersOf(f.maria.id).some((m) => m.kind === own)).toBe(true)
    expect(markersOf(f.varvara.id).some((m) => m.kind === own)).toBe(true)
    await expect(call(editor, 'delete_marker_kind', { id: 'patriarch' })).rejects.toMatchObject({ status: 404 })
  })

  it('markers of sexuality and gender identity stay out while the owner has them off', async () => {
    setIdentityMarkers(owner, false)
    expect((await call(owner, 'list_markers')).map((k: any) => k.id)).not.toContain('lgbtq')
    await expect(call(owner, 'add_marker', { personId: f.maria.id, marker: { kind: 'lgbtq' } })).rejects.toMatchObject({ status: 403 })
    // The switch is the owner's, on the screen: no tool turns it on.
    expect(TOOLS.some((t) => /identity/.test(t.name))).toBe(false)
  })
})

describe('kinds of relationship line', () => {
  it('set_tie_kind_hidden takes a kind out of the list and offers it again, in words, with undo; a review token queues it', async () => {
    expect(asked(editor, 'set_tie_kind_hidden', { id: 'mentorship', hidden: true })).toMatch(/^Отношения: \S.*, Пропадает из списка при добавлении$/)
    await call(editor, 'set_tie_kind_hidden', { id: 'mentorship', hidden: true })
    const hidden = async () => (await call(editor, 'list_tie_kinds')).find((k: any) => k.id === 'mentorship').hidden
    expect(await hidden()).toBe(true)
    await call(editor, 'undo', { historyId: lastEntry().id })
    expect(await hidden()).toBeUndefined()
    expect(await run(token(true), 'set_tie_kind_hidden', { id: 'mentorship', hidden: true })).toMatchObject({ status: 'pending_review' })
    expect(await hidden()).toBeUndefined()
    // The REST route is the same operation, so a token with direct edits may use it too.
    expect(await run(token(false), 'set_tie_kind_hidden', { id: 'mentorship', hidden: false })).toMatchObject({ id: 'mentorship', hidden: false })
    await expect(call(editor, 'set_tie_kind_hidden', { id: 'no-such-kind', hidden: true })).rejects.toMatchObject({ status: 404 })
  })
})

describe('pages', () => {
  it('duplicate_page copies a page with the pages inside it as one change, and one undo takes the copies away', async () => {
    createPage(owner, { personId: f.nikolai.id, title: 'Кузница', parentPageId: f.life.id, content: [] })
    const before = listPages(owner, f.nikolai.id).length
    expect(asked(editor, 'duplicate_page', { id: f.life.id, title: 'Жизнь, черновик' })).toBe('Страница: Жизнь, Дублировать, Название: Жизнь, черновик')
    const copy = await call(editor, 'duplicate_page', { id: f.life.id, title: 'Жизнь, черновик' })
    expect(copy).toMatchObject({ title: 'Жизнь, черновик' })
    expect(listPages(owner, f.nikolai.id).length).toBe(before + 2)
    expect((await call(editor, 'get_page', { id: copy.id })).markdown).toContain('держал кузницу')
    await call(editor, 'undo', { historyId: lastEntry().id })
    expect(listPages(owner, f.nikolai.id).length).toBe(before)
  })

  it('a review token gets a temporary id for the copy; the pages are untouched until a person accepts', async () => {
    const before = listPages(owner, f.nikolai.id).length
    expect(await run(token(true), 'duplicate_page', { id: f.life.id })).toMatchObject({ status: 'pending_review', id: expect.stringMatching(/^tmp_/) })
    expect(listPages(owner, f.nikolai.id).length).toBe(before)
  })
})

describe('the chronicle on the map', () => {
  it('the owner’s assistant writes an entry, reads it back with its version and shape, replaces it with that version, and deletes it with undo', async () => {
    const harbour = savePlace(owner, null, { name: 'Гавань', lat: 44.6, lon: 33.5 })
    const entry = { from: '1872', to: '1874', title: { ru: 'Открыли порт' }, people: [{ personId: f.nikolai.id, text: { ru: 'Работал в порту' } }], shape: { kind: 'places', places: [{ place: harbour.id }] } }
    expect(asked(owner, 'chronicle_put', { key: 'harbour', entry })).toBe('Хроника: Открыли порт, 1872–1874, harbour')
    expect(await call(owner, 'chronicle_put', { key: 'harbour', entry })).toMatchObject({ key: 'harbour', created: true })
    // An agent's entry never turns the map's history on by itself.
    expect(getSwitches(owner)).toMatchObject({ history: false, chronicle: false })
    const listed = await call(owner, 'list_chronicle', { key: 'harbour' })
    expect(listed.shownOnMap).toEqual({ history: false, chronicle: false })
    const got = listed.entries[0]
    expect(got).toMatchObject({ key: 'harbour', from: '1872', to: '1874', title: { ru: 'Открыли порт' }, hasShape: true, people: [{ personId: f.nikolai.id }] })
    expect(got.shape).toMatchObject({ kind: 'places', places: [{ place: harbour.id }] })
    // Replacing needs the version just read; what it sends back keeps the shape.
    await expect(call(owner, 'chronicle_put', { key: 'harbour', entry: { ...entry, title: { ru: 'Порт открыт' } } })).rejects.toMatchObject({ status: 428 })
    await call(owner, 'chronicle_put', { key: 'harbour', seen: got.updatedAt, entry: { from: got.from, to: got.to, title: { ru: 'Порт открыт' }, people: got.people, shape: got.shape } })
    const again = (await call(owner, 'list_chronicle', { key: 'harbour' })).entries[0]
    expect(again).toMatchObject({ title: { ru: 'Порт открыт' }, hasShape: true })
    expect(asked(owner, 'chronicle_delete', { key: 'harbour', seen: again.updatedAt })).toBe('Удалить: Хроника «Порт открыт»')
    await call(owner, 'chronicle_delete', { key: 'harbour', seen: again.updatedAt })
    expect((await call(owner, 'list_chronicle')).entries).toEqual([])
    await call(owner, 'undo', { historyId: lastEntry().id })
    expect((await call(owner, 'list_chronicle')).entries.map((e: any) => e.key)).toEqual(['harbour'])
  })

  it('an editor token reads what it may write; a reader gets nothing while the owner keeps it to themselves; a review token queues', async () => {
    expect((await run(token(false), 'list_chronicle')).entries.map((e: any) => e.key)).toEqual(['harbour'])
    expect((await run(readerToken, 'list_chronicle')).entries).toEqual([])
    expect((await call(reader, 'list_chronicle')).entries).toEqual([])
    await expect(run(readerToken, 'list_chronicle', { key: 'harbour' })).rejects.toMatchObject({ status: 404 })
    expect(await run(token(true), 'chronicle_put', { key: 'fair', entry: { from: '1880', title: { ru: 'Ярмарка' } } })).toMatchObject({ status: 'pending_review' })
    expect((await call(owner, 'list_chronicle')).entries.map((e: any) => e.key)).not.toContain('fair')
  })
})
