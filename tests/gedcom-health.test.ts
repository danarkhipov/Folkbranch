// Health markers in a GEDCOM file and in every read or export that could carry them (1.13): the file has them only when
// an editor asks for them, readers, view links and agents never get them, and what was exported comes back as the same
// markers. Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import { exchangeRoutes } from '../lib/api/routes/exchange'
import { catalogueMarker } from '../lib/genogram'
import { translate } from '../lib/i18n'
import type { Actor } from '../lib/ops/core'
import { exportGedcom, importGedcom } from '../lib/ops/gedcom'
import { saveMarkerKind } from '../lib/ops/genogram'
import { listHistory } from '../lib/ops/history'
import { createPerson, getGraph, graphForPage, updatePerson } from '../lib/ops/people'
import { archiveStream } from '../lib/ops/archive'
import { buildFamilyFile } from '../lib/ops/family-file'
import { searchArchive } from '../lib/ops/search'
import { serializeFamilyText } from '../lib/textformat'
import { toolsFor } from '../lib/ops/tools'
import type { Marker } from '../lib/types'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const link: Actor = { userId: 'share:g', name: 'Guest', role: 'reader', personId: null, guest: { viewId: null, only: null } }
const readToken: Actor = { userId: 'token:ro', name: 'Agent', role: 'reader', personId: null, tokenId: 't-ro', review: false }
const editToken: Actor = { userId: 'token:rw', name: 'Agent', role: 'editor', personId: null, tokenId: 't-rw', review: false }
const ownerToken: Actor = { userId: 'token:ow', name: 'Agent', role: 'owner', personId: null, tokenId: 't-ow', review: false }
const assistant: Actor = { ...owner, assistant: true }

const NOTE = 'zzhealthnote'
const HEALTH = ['asthma', 'depression', 'alcohol-misuse']
const id = { dead: '', alive: '', priv: '', own: '' }
const label = (kind: string) => translate('ru', catalogueMarker(kind)!.label)
const marks = (): Marker[] => [
  { id: 'm1', kind: 'asthma', note: `${NOTE} asthma`, from: '1950', to: '1960', source: 'Clinic card', certainty: 'documented' },
  { id: 'm2', kind: 'depression', note: `${NOTE} depression` },
  { id: 'm3', kind: 'alcohol-misuse', visibility: 'editors' },
  { id: 'm4', kind: 'patriarch', note: 'plain role', visibility: 'readers' },
  { id: 'm5', kind: id.own, note: `${NOTE} own` },
]
/** Anything that names a health marker: its kind id, the archive's own kind, its words in the archive's language, or a note. */
const leaks = (text: string) => [...HEALTH, id.own, 'Custom illness', label('asthma'), label('depression'), NOTE].filter((x) => text.includes(x))
/** An agent may list the archive's own kinds (add_marker needs their ids), so the kind's name is not a leak there: who has it is. */
const personLeaks = (text: string) => leaks(text).filter((x) => x !== 'Custom illness')
const fileFor = (actor: Actor, hide: boolean, version: '5.5.1' | '7.0', health: boolean) => exportGedcom(actor, hide, version, health)

beforeAll(() => {
  id.own = saveMarkerKind(owner, null, { label: 'Custom illness', category: 'health', sensitive: true }).id
  id.dead = createPerson(owner, { givenName: 'Prokhor', surname: 'Healthfield', birthDate: '1900', deathDate: '1970', living: false }).id
  id.alive = createPerson(owner, { givenName: 'Lena', surname: 'Healthfield', birthDate: '1990' }).id
  id.priv = createPerson(owner, { givenName: 'Ira', surname: 'Healthfield', birthDate: '1910', deathDate: '1975', living: false, keepPrivate: true }).id
  for (const p of [id.dead, id.alive, id.priv]) updatePerson(owner, p, { markers: marks() })
  // Made before anything is imported, so each file holds exactly the three people above.
  for (const version of ['5.5.1', '7.0'] as const) { files[version] = fileFor(owner, false, version, true); files[version + ' plain'] = fileFor(owner, false, version, false) }
})
const files: Record<string, string> = {}

describe('the GEDCOM file', () => {
  // Who may get health markers into a file: an editor or the owner, signed in as a person, who asks for them.
  const can = (a: Actor) => a === owner || a === editor
  const actors: [string, Actor][] = [['owner', owner], ['editor', editor], ['reader', reader], ['view link', link], ['read-only token', readToken], ['editor token', editToken], ['owner token', ownerToken], ['assistant', assistant]]
  it.each(actors.flatMap(([name, a]) => (['5.5.1', '7.0'] as const).flatMap((v) => [true, false].flatMap((hide) => [true, false].map((health) => [name, a, v, hide, health] as const)))))(
    '%s, version %s, hide living %s, health asked %s',
    (_name, a, version, hide, health) => {
      const out = fileFor(a, hide, version, health)
      const shown = can(a) && health
      if (!shown) expect(leaks(out)).toEqual([])
      else {
        // The dead person's markers are all there. The living person and the one kept private only when living relatives are not hidden.
        for (const kind of [...HEALTH, id.own]) expect(out).toContain('TYPE ' + kind)
        expect((out.match(/TYPE asthma/g) ?? []).length).toBe(hide ? 1 : 3)
      }
      // The role marker is there for an editor's full file, and a reader's file has only what a reader may see.
      if (!hide && can(a)) expect(out).toContain('TYPE patriarch')
    },
  )

  it('is a plain request away: the default is no health, and a reader\'s "include" changes nothing', async () => {
    const route = exchangeRoutes.find((r) => r.path === 'gedcom/export')!
    const call = async (actor: Actor, q: string) => (await route.handler({ actor, query: new URLSearchParams(q) } as never) as Response).text()
    expect(leaks(await call(owner, 'living=show'))).toEqual([])
    expect(leaks(await call(owner, 'living=show&health=omit'))).toEqual([])
    expect(leaks(await call(owner, 'living=show&health=yes'))).toEqual([])
    expect(await call(owner, 'living=show&health=include')).toContain('TYPE asthma')
    expect(await call(owner, 'living=show&health=include&version=7.0')).toContain('TYPE asthma')
    for (const a of [reader, link, readToken, editToken, ownerToken]) expect(leaks(await call(a, 'living=show&health=include&version=7.0'))).toEqual([])
  })

  it('comes back from a file as the same markers, in both versions, with their dates, notes, source, certainty and who sees them', () => {
    const before = (personId: string) => (getGraph(owner).persons.find((p) => p.id === personId)!.markers ?? []).map(({ id: _id, ...m }) => m)
    for (const version of ['5.5.1', '7.0'] as const) {
      const file = files[version]
      const existing = new Set(getGraph(owner).persons.map((p) => p.id))
      importGedcom(owner, file, 'add')
      const added = getGraph(owner).persons.filter((p) => !existing.has(p.id))
      expect(added).toHaveLength(3)
      for (const [source, name] of [[id.dead, 'Prokhor'], [id.alive, 'Lena'], [id.priv, 'Ira']] as const) {
        const copy = added.find((p) => p.givenName === name)!
        // A file cannot open a sensitive kind to readers: «Readers too» on a health kind or the role marker in the file is as it was written for the role, and dropped for health.
        const got = (copy.markers ?? []).map(({ id: _id, ...m }) => m)
        const want = before(source).map((m) => (m.visibility === 'readers' && HEALTH.includes(m.kind) ? { ...m, visibility: undefined } : m))
        expect(got.map((m) => JSON.stringify(Object.fromEntries(Object.entries(m).sort())))).toEqual(want.map((m) => JSON.stringify(Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined).sort()))))
        expect(copy.markers!.find((m) => m.kind === 'asthma')).toMatchObject({ note: `${NOTE} asthma`, from: '1950', to: '1960', source: 'Clinic card', certainty: 'documented' })
        expect(copy.markers!.find((m) => m.kind === 'alcohol-misuse')).toMatchObject({ visibility: 'editors' })
        // Still health, still kept from readers.
        expect(leaks(JSON.stringify(getGraph(reader).persons.find((p) => p.id === copy.id)))).toEqual([])
      }
    }
  })

  it('does not bring them back from a file made without them', () => {
    const existing = new Set(getGraph(owner).persons.map((p) => p.id))
    importGedcom(owner, files['5.5.1 plain'], 'add')
    const added = getGraph(owner).persons.filter((p) => !existing.has(p.id))
    expect(added).toHaveLength(3)
    expect(added.flatMap((p) => p.markers ?? []).map((m) => m.kind)).toEqual(['patriarch', 'patriarch', 'patriarch'])
  })
})

describe('reads that must not show health markers', () => {
  it('a reader, a view link and a read-only token get them nowhere', () => {
    for (const a of [reader, link, readToken]) {
      expect(leaks(JSON.stringify(getGraph(a)))).toEqual([])
      expect(leaks(JSON.stringify(searchArchive(a, NOTE)))).toEqual([])
      expect(leaks(JSON.stringify(searchArchive(a, 'asthma')))).toEqual([])
      expect(leaks(JSON.stringify(listHistory(a)))).toEqual([])
      expect(leaks(JSON.stringify(listHistory(a, 100, id.dead)))).toEqual([])
    }
  })

  it.each([['assistant', assistant, 'assistant'], ['owner token over MCP', ownerToken, 'mcp'], ['editor token over MCP', editToken, 'mcp'], ['read-only token over MCP', readToken, 'mcp']] as const)(
    'an agent reads none of them: %s', async (_n, a, surface) => {
      const tools = toolsFor(a, surface)
      const run = async (name: string, args: Record<string, unknown>) => JSON.stringify(await tools.find((t) => t.name === name)!.run(a, args))
      const outs = [
        await run('get_person', { id: id.dead }),
        ...(a.role === 'reader' ? [] : [await run('get_person', { id: id.alive })]),
        await run('get_people', { ids: [id.dead, id.alive, id.priv] }),
        await run('search_archive', { query: NOTE }),
        await run('search_archive', { query: 'asthma' }),
        await run('get_history', { limit: 100 }),
        await run('export_gedcom', { hideLiving: false, version: '7.0' }),
        await run('export_gedcom', { hideLiving: false }),
      ]
      for (const [i, o] of outs.entries()) expect(personLeaks(o), 'call ' + i).toEqual([])
      const out = outs.join('\n')
      expect(out).toContain('"patriarch"')
    },
  )

  it('the whole graph a token fetches over REST has none of them either, while a person\'s own page of it does', () => {
    const body = (a: Actor) => graphForPage(a).body()
    expect(leaks(body(owner))).toContain('asthma')
    expect(leaks(body(editor))).toContain('asthma')
    for (const a of [readToken, editToken, ownerToken]) {
      expect(personLeaks(body(a)), a.userId).toEqual([])
      // What an agent may read is still there.
      expect(body(a)).toContain('"patriarch"')
    }
    // Another request is not served from the cache of the first.
    expect(leaks(body(owner))).toContain('asthma')
  })

  it('the history an editor token and the assistant read does not name them either, while a person\'s own history does', () => {
    // The owner's own history shows what changed (the marker's words), so the leak list must be empty only for agents.
    expect(leaks(JSON.stringify(listHistory(owner)))).not.toEqual([])
    for (const a of [assistant, editToken, ownerToken]) expect(personLeaks(JSON.stringify(listHistory(a)))).toEqual([])
  })
})

describe('other ways out', () => {
  it('the family file for relatives and the plain-text chart carry none, whoever makes them', async () => {
    expect(leaks((await buildFamilyFile(owner)).html)).toEqual([])
    for (const a of [owner, editor, reader, editToken]) expect(leaks(serializeFamilyText(getGraph(a), 'Test'))).toEqual([])
    await expect(buildFamilyFile(editor)).rejects.toMatchObject({ status: 403 })
  })

  it('the whole archive copy is for the owner alone: it holds everything, so nobody else can ask for it', async () => {
    for (const a of [editor, reader, link, editToken]) await expect(archiveStream(a)).rejects.toMatchObject({ status: 403 })
  })
})
