// «Seen only by editors, always»: markers of sexuality and gender identity and Jehovah's Witnesses never reach a reader,
// a view link, a read-only token, a reader's or a shareable GEDCOM, search or the browser demo, whatever a card says
// about them (an editor could choose «Readers too» before this rule). Enforced by the server. Invented people only.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { demoApi } from '../lib/browser-demo/api'
import { getDb, schema } from '../lib/db'
import { MARKER_CATEGORIES, MARKERS, markerKinds } from '../lib/genogram'
import { buildMcpServer } from '../lib/mcp'
import type { Actor } from '../lib/ops/core'
import { exportGedcom, importGedcom } from '../lib/ops/gedcom'
import { listMarkerKinds, saveMarkerKind, setIdentityMarkers } from '../lib/ops/genogram'
import { createPerson, getGraph, updatePerson } from '../lib/ops/people'
import { searchArchive } from '../lib/ops/search'
import type { Marker } from '../lib/types'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const link: Actor = { userId: 'share:g', name: 'Guest', role: 'reader', personId: null, guest: { viewId: null, only: null } }
const readToken: Actor = { userId: 'token:ro', name: 'Agent', role: 'reader', personId: null, tokenId: 't-ro', review: false }

const ALWAYS = MARKERS.filter((m) => m.editorsOnly).map((m) => m.id)
const id = { dead: '', self: '', own: '' }
const NOTE = 'zzsecretnote'
/** What a card held before the rule: the choice «Readers too», written straight to the row. */
const store = (personId: string, markers: Marker[]) => getDb().update(schema.persons).set({ markers: JSON.stringify(markers), updatedAt: Date.now() }).where(eq(schema.persons.id, personId)).run()
const opened = (kind: string): Marker => ({ id: `m-${kind}`, kind, note: `${NOTE} ${kind}`, visibility: 'readers' })
const kindsOf = (graph: { persons: { id: string; markers?: Marker[] }[] }, personId: string) => (graph.persons.find((p) => p.id === personId)?.markers ?? []).map((m) => m.kind).sort()
/** Nothing in an answer may name one of the kinds, its note or the archive's own kind. */
const leaks = (answer: unknown) => {
  const text = typeof answer === 'string' ? answer : JSON.stringify(answer)
  return [NOTE, 'Moonlight', id.own, ...ALWAYS.flatMap((k) => [`"kind":"${k}"`, `TYPE ${k}\n`])].filter((x) => x && text.includes(x))
}

beforeAll(() => {
  setIdentityMarkers(owner, true)
  id.dead = createPerson(owner, { givenName: 'Prokhor', surname: 'Oakfield', birthDate: '1880', deathDate: '1950', living: false }).id
  id.self = createPerson(owner, { givenName: 'Lena', surname: 'Oakfield', birthDate: '1990' }).id
  id.own = saveMarkerKind(editor, null, { label: 'Moonlight', category: 'gender', sensitive: false }).id
  // As a card saved before the rule, with the own kind's row not sensitive either.
  getDb().update(schema.markerKinds).set({ sensitive: false, updatedAt: Date.now() }).where(eq(schema.markerKinds.id, id.own)).run()
  const all = [...ALWAYS, id.own].map(opened)
  // Controls: another sensitive kind an editor opened, and a faith on a card of the dead, both still readable.
  store(id.dead, [...all, opened('alcohol-misuse'), { id: 'm-faith', kind: 'orthodox' }])
  store(id.self, [...all, { id: 'm-faith2', kind: 'orthodox' }, { id: 'm-study', kind: 'first-higher-education' }])
})

describe('kinds for editors only', () => {
  it('are sexuality and gender identity and Jehovah\'s Witnesses, all sensitive', () => {
    expect(ALWAYS.sort()).toEqual([...MARKERS.filter((m) => m.category === 'gender' || m.id === 'jehovahs-witness').map((m) => m.id)].sort())
    expect(ALWAYS).toHaveLength(12)
    expect(MARKERS.filter((m) => m.optIn).every((m) => m.editorsOnly)).toBe(true)
    expect(MARKERS.filter((m) => m.editorsOnly).every((m) => m.sensitive)).toBe(true)
    expect(MARKER_CATEGORIES.filter((c) => c.editorsOnly).map((c) => c.id)).toEqual(['gender'])
    expect(markerKinds(listMarkerKinds(owner)).find((k) => k.id === id.own)).toMatchObject({ editorsOnly: true, sensitive: true })
  })

  it('never reach a reader or a view link, though the card opened them', () => {
    for (const a of [reader, link, readToken]) {
      expect(kindsOf(getGraph(a), id.dead)).toEqual(['alcohol-misuse', 'orthodox'])
      // What is left of the graph and the list of kinds names none of them.
      expect(leaks(getGraph(a)).filter((x) => x !== NOTE)).toEqual([])
      expect(leaks(listMarkerKinds(a))).toEqual([])
    }
    // A reader on their own living card: the faith stays kept back while they live, as before.
    expect(kindsOf(getGraph({ ...reader, personId: id.self }), id.self)).toEqual(['first-higher-education'])
    expect(getGraph(owner).persons.find((p) => p.id === id.dead)!.markers).toHaveLength(ALWAYS.length + 3)
  })

  it('never reach a read-only agent over MCP', async () => {
    const [x, y] = InMemoryTransport.createLinkedPair()
    await buildMcpServer(readToken).connect(y)
    const c = new Client({ name: 'test', version: '1' })
    await c.connect(x)
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await c.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
      expect(r.isError).toBeFalsy()
      return r.content[0].text
    }
    const person = JSON.parse(await call('get_person', { id: id.dead })) as { person: { markers: Marker[] } }
    // Opening a marker to relatives does not open it to an agent.
    expect(person.person.markers.map((m) => m.kind)).toEqual(['orthodox'])
    const listed = await call('list_markers', {})
    expect(listed).not.toMatch(new RegExp(`Moonlight|"(${ALWAYS.join('|')})"`))
    for (const hideLiving of [true, false]) expect(leaks(await call('export_gedcom', { hideLiving })).filter((s) => s !== NOTE)).toEqual([])
  })

  it('are left out of a reader\'s GEDCOM and of a shareable one an editor makes', () => {
    for (const out of [exportGedcom(reader, true), exportGedcom(reader, false), exportGedcom(link, true), exportGedcom(editor, true)]) {
      expect(out).not.toMatch(new RegExp(`Moonlight|TYPE (${ALWAYS.join('|')})\\b|${NOTE} (${ALWAYS.join('|')})`))
      expect(out).not.toContain('TYPE alcohol-misuse')
    }
    // The editor's own full copy of the archive keeps them: nothing is lost.
    expect(exportGedcom(editor, false)).toContain('TYPE jehovahs-witness')
  })

  it('cannot be found by searching', () => {
    for (const a of [reader, link, readToken]) {
      for (const q of [NOTE, 'jehovah', 'Иеговы', 'lesbian', 'Лесбиянка', 'Moonlight']) expect(searchArchive(a, q)).toMatchObject({ results: [], total: 0 })
    }
  })

  it('are kept from readers by the browser demo too', async () => {
    for (const a of [reader, link]) {
      const graph = await demoApi(a, 'GET', 'graph', undefined) as ReturnType<typeof getGraph>
      expect(kindsOf(graph, id.dead)).toEqual(['alcohol-misuse', 'orthodox'])
      expect(leaks(await demoApi(a, 'GET', 'marker-kinds', undefined))).toEqual([])
      expect(leaks(await demoApi(a, 'GET', 'history', undefined))).toEqual([])
    }
  })

  it('cannot be opened to readers any more, and a card that already says so can still be edited', () => {
    const fresh = createPerson(owner, { givenName: 'Ira', surname: 'Vale', birthDate: '1900', deathDate: '1980', living: false }).id
    for (const kind of [...ALWAYS, id.own]) {
      expect(() => updatePerson(owner, fresh, { markers: [{ id: `n-${kind}`, kind, visibility: 'readers' }] })).toThrow(/only by editors/)
    }
    expect(() => createPerson(owner, { givenName: 'Nina', markers: [{ id: 'n1', kind: 'gay', visibility: 'readers' }] })).toThrow(/only by editors/)
    updatePerson(editor, fresh, { markers: [{ id: 'ok', kind: 'gay' }, { id: 'ok2', kind: 'alcohol-misuse', visibility: 'readers' }] })
    // Turning a kept-back one into an opened one is a new choice too.
    expect(() => updatePerson(editor, fresh, { markers: [{ id: 'ok', kind: 'gay', visibility: 'readers' }] })).toThrow(/only by editors/)
    const held = getGraph(owner).persons.find((p) => p.id === id.dead)!.markers!
    updatePerson(editor, id.dead, { markers: held.map((m) => (m.kind === 'gay' ? { ...m, note: `${NOTE} later` } : m)) })
    expect(kindsOf(getGraph(reader), id.dead)).toEqual(['alcohol-misuse', 'orthodox'])
  })

  it('are not opened by a file either', () => {
    const file = ['0 HEAD', '1 GEDC', '2 VERS 5.5.1', '0 @I1@ INDI', '1 NAME Ugo /Fenn/', '1 DEAT Y', '1 _GENOGRAM Witness', '2 TYPE jehovahs-witness', '2 _VIS readers', `1 _GENOGRAM Moonlight`, `2 TYPE ${id.own}`, '2 _VIS readers', '0 TRLR'].join('\n')
    importGedcom(editor, file)
    const ugo = getGraph(owner).persons.find((p) => p.givenName === 'Ugo')!
    expect(ugo.markers!.map((m) => m.visibility)).toEqual([undefined, undefined])
    expect(kindsOf(getGraph(reader), ugo.id)).toEqual([])
  })

  it('stay sensitive when an archive\'s own kind is put in that category', () => {
    const made = saveMarkerKind(editor, null, { label: 'Later', category: 'achievements', sensitive: false }).id
    saveMarkerKind(editor, made, { category: 'gender' })
    expect(listMarkerKinds(owner).find((k) => k.id === made)!.sensitive).toBe(true)
    saveMarkerKind(editor, made, { sensitive: false })
    expect(listMarkerKinds(owner).find((k) => k.id === made)!.sensitive).toBe(true)
  })
})
