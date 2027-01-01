// Genogram markers on cards: stored with the card, kept from readers when sensitive, carried through GEDCOM, merges,
// undo and the history, and the archive's own kinds managed like places. Invented people only.
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '../lib/ops/core'
import type { Marker } from '../lib/types'

const owner: Actor = { userId: 'o', name: 'Owner', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor', role: 'editor', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader', role: 'reader', personId: null }
const guest: Actor = { userId: 'share:g', name: 'Guest', role: 'reader', personId: null, guest: { viewId: null, only: null } }

let people: typeof import('../lib/ops/people')
let genogram: typeof import('../lib/ops/genogram')
let core: typeof import('../lib/ops/core')
let gedcom: typeof import('../lib/ops/gedcom')
let settings: typeof import('../lib/ops/settings')
const id = { dead: '', living: '' }

const mk = (kind: string, more: Partial<Marker> = {}): Marker => ({ id: `${kind}-${Math.random().toString(36).slice(2, 8)}`, kind, ...more })
const kinds = (a: Actor, personId: string) => (people.getGraph(a).persons.find((p) => p.id === personId)?.markers ?? []).map((m) => m.kind).sort()
const lastHistory = () => settings.listHistory(owner, 1)[0]

beforeAll(async () => {
  people = await import('../lib/ops/people')
  genogram = await import('../lib/ops/genogram')
  core = await import('../lib/ops/core')
  gedcom = await import('../lib/ops/gedcom')
  settings = await import('../lib/ops/settings')
  id.dead = people.createPerson(owner, { givenName: 'Prokhor', surname: 'Oakfield', birthDate: '1880', deathDate: '1950', living: false }).id
  id.living = people.createPerson(owner, { givenName: 'Lena', surname: 'Oakfield', birthDate: '1990' }).id
})

describe('markers on a card', () => {
  it('are saved as a list on the card and read back whole', () => {
    people.updatePerson(editor, id.dead, { markers: [mk('patriarch', { from: '1910', to: '1950', note: 'Kept the farm', source: 'Aunt Vera', certainty: 'family' })] })
    const [m] = people.getGraph(owner).persons.find((p) => p.id === id.dead)!.markers!
    expect(m).toMatchObject({ kind: 'patriarch', from: '1910', to: '1950', note: 'Kept the farm', source: 'Aunt Vera', certainty: 'family' })
  })
  it('refuse a kind nobody knows, and one marker listed twice', () => {
    expect(() => people.updatePerson(editor, id.dead, { markers: [mk('no-such-kind')] })).toThrow(/unknown marker kind/)
    const twice = mk('patriarch')
    expect(() => people.updatePerson(editor, id.dead, { markers: [twice, twice] })).toThrow(/twice/)
  })
  it('cannot be written by a reader', () => {
    expect(() => people.updatePerson(reader, id.dead, { markers: [] })).toThrow()
  })
  it('merge with an edit made meanwhile, as facts do', () => {
    const seen = people.getGraph(owner).persons.find((p) => p.id === id.dead)!.markers!
    people.updatePerson(owner, id.dead, { markers: [...seen, mk('longevity')] })
    // Another editor still holds the old list and adds their own: both stay.
    people.updatePerson(editor, id.dead, { markers: [...seen, mk('ww2-participant')] }, { markers: seen })
    expect(kinds(owner, id.dead)).toEqual(['longevity', 'patriarch', 'ww2-participant'])
  })
})

describe('what a reader sees', () => {
  beforeAll(() => {
    // Identity markers only while the owner offers them; the one put on then stays after they are turned off.
    genogram.setIdentityMarkers(owner, true)
    people.updatePerson(owner, id.dead, { markers: [mk('patriarch'), mk('alcohol-misuse'), mk('repressed'), mk('lgbtq'), mk('chronic-illness', { visibility: 'readers' }), mk('longevity', { visibility: 'editors' })] })
    genogram.setIdentityMarkers(owner, false)
    people.updatePerson(owner, id.living, { markers: [mk('first-higher-education'), mk('emigrant'), mk('cancer')] })
  })
  it('keeps sensitive kinds and markers kept back on purpose from readers and view links, and shows the rest', () => {
    for (const a of [reader, guest]) expect(kinds(a, id.dead)).toEqual(['chronic-illness', 'patriarch', 'repressed'])
    expect(kinds(owner, id.dead)).toHaveLength(6)
    expect(kinds(editor, id.dead)).toHaveLength(6)
  })
  it('keeps a kind that is sensitive only while the person lives, until the card says they died', () => {
    // A reader sees the living only on their own card; there, emigration is still kept back, and the illness always.
    const self: Actor = { ...reader, personId: id.living }
    expect(kinds(self, id.living)).toEqual(['first-higher-education'])
    expect(kinds(reader, id.dead)).toContain('repressed')
  })
  it('gives a reader no markers at all on a living relative', () => {
    expect(kinds(reader, id.living)).toEqual([])
  })
  it('leaves hidden markers out of a reader\'s GEDCOM', () => {
    const out = gedcom.exportGedcom(reader, true)
    expect(out).toMatch(/_GENOGRAM .*\n2 TYPE patriarch/)
    expect(out).not.toMatch(/alcohol-misuse|lgbtq|longevity|cancer/)
  })
})

describe("the archive's own kinds", () => {
  let own = ''
  it('are added by an editor, sensitive unless said otherwise, and refused to a reader', () => {
    expect(() => genogram.saveMarkerKind(reader, null, { label: 'Beekeeper' })).toThrow()
    own = genogram.saveMarkerKind(editor, null, { label: 'Beekeeper', category: 'achievements', icon: 'flower-2' }).id
    expect(own.startsWith('custom:')).toBe(true)
    expect(genogram.listMarkerKinds(owner).find((k) => k.id === own)).toMatchObject({ label: 'Beekeeper', sensitive: true, builtin: false })
    // A reader is not told that a sensitive kind exists, nor shown it on a card.
    people.updatePerson(editor, id.dead, { markers: [mk(own)] })
    expect(genogram.listMarkerKinds(reader).some((k) => k.id === own)).toBe(false)
    expect(kinds(reader, id.dead)).toEqual([])
    genogram.saveMarkerKind(editor, own, { sensitive: false })
    expect(kinds(reader, id.dead)).toEqual([own])
  })
  it('a sensitive own kind an editor opened to readers on a card comes with that marker, and no other sensitive kind does', () => {
    const opened = genogram.saveMarkerKind(editor, null, { label: 'Moonshiner' }).id
    const unused = genogram.saveMarkerKind(editor, null, { label: 'Smuggler' }).id
    const kept = genogram.saveMarkerKind(editor, null, { label: 'Debtor' }).id
    const before = people.getGraph(owner).persons.find((p) => p.id === id.dead)!.markers!
    people.updatePerson(editor, id.dead, { markers: [...before, mk(opened, { visibility: 'readers' }), mk(kept)] })
    for (const a of [reader, guest]) {
      const listed = genogram.listMarkerKinds(a).map((k) => k.id)
      expect(kinds(a, id.dead)).toContain(opened)
      expect(listed).toContain(opened)
      expect(listed).not.toContain(unused)
      expect(listed).not.toContain(kept)
    }
    // A reader who is not sent the card is not told about the kind either.
    const elsewhere: Actor = { ...guest, guest: { viewId: null, only: new Set([id.living]) } }
    expect(genogram.listMarkerKinds(elsewhere).map((k) => k.id)).not.toContain(opened)
    people.updatePerson(editor, id.dead, { markers: before })
  })
  it('hide a catalogue kind from the picker without touching cards that carry it', () => {
    genogram.saveMarkerKind(editor, 'patriarch', { hidden: true })
    expect(genogram.listMarkerKinds(owner).find((k) => k.id === 'patriarch')).toMatchObject({ builtin: true, hidden: true })
    expect(() => genogram.saveMarkerKind(editor, 'patriarch', { label: 'Renamed' })).toThrow()
    genogram.saveMarkerKind(editor, 'patriarch', { hidden: false })
  })
  it('keep the order they are put in', () => {
    const second = genogram.saveMarkerKind(editor, null, { label: 'Storyteller' }).id
    genogram.orderMarkerKinds(editor, [second, own])
    const order = genogram.listMarkerKinds(owner).filter((k) => !k.builtin).sort((a, b) => a.position - b.position).map((k) => k.id)
    expect(order.slice(0, 2)).toEqual([second, own])
  })
  it('take their markers off every card when deleted, and one undo brings both back', () => {
    expect(genogram.markerUses(editor, own)).toEqual({ cards: 1 })
    expect(genogram.deleteMarkerKind(editor, own)).toEqual({ cards: 1 })
    expect(kinds(owner, id.dead)).toEqual([])
    expect(genogram.listMarkerKinds(owner).some((k) => k.id === own)).toBe(false)
    core.undo(owner, lastHistory().id, 'Undo')
    expect(kinds(owner, id.dead)).toEqual([own])
    expect(genogram.listMarkerKinds(owner).find((k) => k.id === own)?.label).toBe('Beekeeper')
  })
  it('offer markers of sexuality and gender identity only once the owner turns them on', () => {
    expect(genogram.identityMarkersOn()).toBe(false)
    expect(() => genogram.setIdentityMarkers(editor, true)).toThrow()
    genogram.setIdentityMarkers(owner, true)
    expect(genogram.identityMarkersOn()).toBe(true)
    genogram.setIdentityMarkers(owner, false)
  })
})

describe('undo and history', () => {
  it('say which marker came or went, and an undo takes it back', () => {
    const before = people.getGraph(owner).persons.find((p) => p.id === id.living)!.markers!
    people.updatePerson(editor, id.living, { markers: [...before, mk('twin', { from: '1990' })] })
    const entry = settings.listHistory(owner, 1)[0]
    expect(entry.details?.find((d) => d.after?.includes('1990'))?.after).toMatch(/Близнец 1990/)
    core.undo(owner, entry.id, 'Undo')
    expect(kinds(owner, id.living)).not.toContain('twin')
  })
})

describe('GEDCOM', () => {
  it('writes each marker as _GENOGRAM with its kind, years, note and source, and reads it back as the same marker', async () => {
    const { parseGedcom } = await import('../lib/gedcom')
    people.updatePerson(owner, id.dead, { markers: [mk('patriarch', { from: '1910', to: '1950', note: 'Kept the farm\nand the mill', source: 'Aunt Vera', certainty: 'family', visibility: 'readers' })] })
    const text = gedcom.exportGedcom(owner, false)
    expect(text).toMatch(/1 _GENOGRAM Патриарх\n2 TYPE patriarch\n2 DATE FROM 1910 TO 1950\n2 NOTE Kept the farm\n3 CONT and the mill\n2 SOUR Aunt Vera\n2 _CERT family\n2 _VIS readers/)
    const read = parseGedcom(text).persons.find((p) => p.surname === 'Oakfield' && p.givenName === 'Prokhor')!
    expect(read.markers).toEqual([{ kind: 'patriarch', label: 'Патриарх', note: 'Kept the farm\nand the mill', from: '1910', to: '1950', source: 'Aunt Vera', certainty: 'family', visibility: 'readers' }])
  })
  it('matches a kind it does not know by its label, and makes a kind of the archive\'s own for a new one', () => {
    const file = ['0 HEAD', '1 GEDC', '2 VERS 5.5.1', '0 @I1@ INDI', '1 NAME Ivo /Brook/', '1 _GENOGRAM Storyteller', '2 TYPE custom:elsewhere1', '1 _GENOGRAM Lighthouse keeper', '2 TYPE custom:elsewhere2', '1 _GENOGRAM Lighthouse keeper', '0 TRLR'].join('\n')
    const before = genogram.listMarkerKinds(owner).length
    gedcom.importGedcom(editor, file)
    const all = genogram.listMarkerKinds(owner)
    expect(all).toHaveLength(before + 1)
    const keeper = all.find((k) => k.label === 'Lighthouse keeper')!
    expect(keeper.sensitive).toBe(true)
    const ivo = people.getGraph(owner).persons.find((p) => p.givenName === 'Ivo')!
    expect(ivo.markers!.map((m) => m.kind).sort()).toEqual([all.find((k) => k.label === 'Storyteller')!.id, keeper.id, keeper.id].sort())
  })
})

describe('merging two cards', () => {
  it('keeps the markers of both, once each', async () => {
    const { mergePeople } = await import('../lib/ops/merge-people')
    const a = people.createPerson(owner, { givenName: 'Mara', surname: 'Dale', birthDate: '1900', deathDate: '1980', living: false, markers: [mk('matriarch'), mk('orphan')] }).id
    const b = people.createPerson(owner, { givenName: 'Mara', surname: 'Dale', birthDate: '1900', deathDate: '1980', living: false, markers: [mk('orphan'), mk('evacuated', { from: '1941' })] }).id
    const at = (pid: string) => people.getPersonRow(pid).updatedAt
    mergePeople(owner, { keepId: a, dropId: b, seen: { keep: at(a), drop: at(b) } })
    expect(kinds(owner, a)).toEqual(['evacuated', 'matriarch', 'orphan'])
  })
})

describe('agents', () => {
  it('add and remove one marker through the operations, keeping the others', async () => {
    const { OPS } = await import('../lib/ops/registry')
    const assistant: Actor = { ...editor, assistant: true }
    const before = kinds(owner, id.living)
    const { markerId } = OPS.add_marker.apply(assistant, { personId: id.living, marker: { kind: 'kinkeeper', from: '2010' } })
    expect(kinds(owner, id.living)).toEqual([...before, 'kinkeeper'].sort())
    expect(() => OPS.add_marker.prepare!(assistant, { personId: id.living, marker: { kind: 'made-up' } })).toThrow(/unknown marker kind/)
    OPS.remove_marker.apply(assistant, { personId: id.living, markerId })
    expect(kinds(owner, id.living)).toEqual(before)
  })
})

describe('the chart layer and its legend', () => {
  it('draw for a reader only what the reader was sent, so the legend never names a hidden kind', async () => {
    const { chartMarks, legendOf, markerKinds } = await import('../lib/genogram')
    const { DEFAULT_CHART_LAYERS } = await import('../lib/chart-layers')
    const view = (a: Actor) => {
      const kinds = markerKinds(genogram.listMarkerKinds(a))
      return legendOf(chartMarks(people.getGraph(a).persons, new Map(kinds.map((k) => [k.id, k])), DEFAULT_CHART_LAYERS))
    }
    people.updatePerson(owner, id.dead, { markers: [mk('patriarch'), mk('alcohol-misuse'), mk('suicide-death'), mk('repressed')] })
    const kindsIn = (l: ReturnType<typeof view>) => l.flatMap((g) => g.kinds.map((k) => k.kind.id))
    expect(kindsIn(view(owner))).toEqual(expect.arrayContaining(['patriarch', 'alcohol-misuse', 'suicide-death', 'repressed']))
    for (const a of [reader, guest]) {
      const legend = view(a)
      expect(kindsIn(legend)).not.toContain('alcohol-misuse')
      expect(kindsIn(legend)).not.toContain('suicide-death')
      expect(legend.map((g) => g.category)).not.toContain('health')
      expect(kindsIn(legend)).toEqual(expect.arrayContaining(['patriarch', 'repressed']))
    }
  })
  it('leave out the categories a viewer turned off, and everything when markers are off', async () => {
    const { chartMarks, markerKinds } = await import('../lib/genogram')
    const kinds = markerKinds([])
    const byId = new Map(kinds.map((k) => [k.id, k]))
    const p = { id: 'x', markers: [mk('patriarch'), mk('ww2-participant'), mk('twin')] }
    expect(chartMarks([p], byId, { markers: true, hidden: [] }).get('x')!.map((k) => k.id)).toEqual(['patriarch', 'twin', 'ww2-participant'])
    expect(chartMarks([p], byId, { markers: true, hidden: ['history'] }).get('x')!.map((k) => k.id)).toEqual(['patriarch', 'twin'])
    expect(chartMarks([p], byId, { markers: false, hidden: [] }).size).toBe(0)
    // A masked card carries nothing, whatever it held.
    expect(chartMarks([{ ...p, hidden: true }], byId, { markers: true, hidden: [] }).size).toBe(0)
  })
  it('remember the choice safely: a damaged or foreign value falls back to the default for that part', async () => {
    const { parseChartLayers, DEFAULT_CHART_LAYERS } = await import('../lib/chart-layers')
    expect(parseChartLayers(null)).toEqual(DEFAULT_CHART_LAYERS)
    expect(parseChartLayers('{not json')).toEqual(DEFAULT_CHART_LAYERS)
    expect(parseChartLayers('"text"')).toEqual(DEFAULT_CHART_LAYERS)
    expect(parseChartLayers(JSON.stringify({ markers: false, legend: 'yes', hidden: ['health', 3, '', 'health'] }))).toEqual({ ...DEFAULT_CHART_LAYERS, markers: false, hidden: ['health'] })
  })
})

describe('the catalogue', () => {
  it('draws every icon it names on paper as real paths, not a stand-in ring', async () => {
    const { MARKER_ICONS } = await import('../components/genogram-icons')
    const { iconPaths, FALLBACK_PATHS } = await import('../lib/genogram-paths')
    const { MARKERS } = await import('../lib/genogram')
    for (const m of MARKERS) expect(MARKER_ICONS[m.icon], m.icon).toBeTruthy()
    for (const [name, Icon] of Object.entries(MARKER_ICONS)) expect(iconPaths(Icon), name).not.toBe(FALLBACK_PATHS)
    expect(iconPaths({ render: () => null } as never)).toBe(FALLBACK_PATHS)
  })
  it('writes every icon into a PDF: arc flags run together, as the icons write them, are spelled out first', async () => {
    const { MARKER_ICONS } = await import('../components/genogram-icons')
    const { iconPaths, plainPath } = await import('../lib/genogram-paths')
    const { PDFDocument, rgb } = await import('pdf-lib')
    expect(plainPath('M20 19a2 2 0 0022 17V5')).toBe('M 20 19 a 2 2 0 0 0 22 17 V 5')
    const page = (await PDFDocument.create()).addPage([100, 100])
    for (const [name, Icon] of Object.entries(MARKER_ICONS)) for (const d of iconPaths(Icon)) expect(() => page.drawSvgPath(d, { x: 0, y: 100, scale: 1, borderColor: rgb(0, 0, 0), borderWidth: 1 }), name).not.toThrow()
  })
  it('has unique ids, a known category for each marker, and never both kinds of sensitivity on one', async () => {
    const { MARKERS, MARKER_CATEGORIES } = await import('../lib/genogram')
    expect(new Set(MARKERS.map((m) => m.id)).size).toBe(MARKERS.length)
    const cats = new Set(MARKER_CATEGORIES.map((c) => c.id))
    for (const m of MARKERS) {
      expect(cats.has(m.category), m.id).toBe(true)
      expect(m.sensitive && m.sensitiveWhileLiving, m.id).toBeFalsy()
    }
    expect(MARKERS.filter((m) => m.optIn).map((m) => m.id).sort()).toEqual(['asexual', 'bisexual', 'came-out', 'gay', 'intersex', 'lesbian', 'lgbtq', 'nonbinary', 'persecuted-for-orientation', 'queer', 'transgender'])
  })
  it('gives each marker its own drawing, none of the legend button\'s and none the owner turned down', async () => {
    const { MARKERS } = await import('../lib/genogram')
    const uses = new Map<string, string[]>()
    for (const m of MARKERS) uses.set(m.icon, [...(uses.get(m.icon) ?? []), m.id])
    expect([...uses].filter(([, ids]) => ids.length > 1)).toEqual([])
    // book-marked is the Legend button (components/chart-bars.tsx, components/legend-panel.tsx).
    for (const icon of ['book-marked', 'tabler:gender-bigender', 'tabler:gender-agender', 'tabler:gender-hermaphrodite']) expect(uses.has(icon), icon).toBe(false)
  })
  it('asks for the text form of every glyph that could turn into a colour emoji', async () => {
    const { MARKERS } = await import('../lib/genogram')
    const prone = MARKERS.filter((m) => {
      const chars = [...m.glyph]
      // Emoji by default ignores U+FE0E on some devices; any other emoji needs it right after.
      return chars.some((c, i) => /\p{Emoji_Presentation}/u.test(c) || (/\p{Emoji}/u.test(c) && chars[i + 1] !== '\uFE0E'))
    })
    expect(prone.map((m) => `${m.id} ${m.glyph}`)).toEqual([])
  })
  it('tells the financial provider from the caregiver at badge size: a hand with coins, a house with a cross', async () => {
    const { catalogueMarker } = await import('../lib/genogram')
    expect(catalogueMarker('breadwinner')?.icon).toBe('hand-coins')
    expect(catalogueMarker('caregiver')?.icon).toBe('house-plus')
  })
  it('gives the demo family only real kinds, on real people, within their lives', async () => {
    const { DEMO_FAMILY } = await import('../lib/demo-data/demo-family')
    const { catalogueMarker } = await import('../lib/genogram')
    const byKey = new Map(DEMO_FAMILY.people.map((p) => [p.key, p]))
    for (const m of DEMO_FAMILY.markers ?? []) {
      const p = byKey.get(m.person)
      expect(p, m.person).toBeTruthy()
      expect(catalogueMarker(m.kind), m.kind).toBeTruthy()
      const born = Number(p!.birth.slice(0, 4)), died = p!.death ? Number(p!.death.slice(0, 4)) : 9999
      for (const y of [m.from, m.to].filter(Boolean).map(Number)) expect(y >= born && y <= died, `${m.person} ${m.kind} ${y}`).toBe(true)
    }
  })
})

describe('what a badge on the chart says', () => {
  it('names each kind with its category, years and note, and the rest under "+n"', async () => {
    const { markTip, markSpoken } = await import('../components/graph-parts')
    const { markerKinds } = await import('../lib/genogram')
    const byId = new Map(markerKinds([]).map((k) => [k.id, k]))
    const p = { id: 'x', givenName: 'A', surname: 'B', markers: [mk('patriarch', { from: '1910', to: '1950', note: 'Kept the farm' }), mk('twin')] } as never
    const lines = markTip(p, [byId.get('patriarch')!, byId.get('twin')!], 'en')
    expect(markSpoken(lines)).toBe('Patriarch, Family roles, 1910–1950: Kept the farm; Twin, Life events')
    expect(markSpoken(markTip(p, [byId.get('patriarch')!], 'ru'))).toBe('Патриарх, Роли в семье, 1910–1950: Kept the farm')
  })
  it('can name for a reader only what the reader was sent: no hidden kind, no note of one', async () => {
    const { markTip, markSpoken } = await import('../components/graph-parts')
    const { chartMarks, markerKinds } = await import('../lib/genogram')
    people.updatePerson(owner, id.dead, { markers: [mk('patriarch', { note: 'Head of the house' }), mk('alcohol-misuse', { note: 'Drank after the war' }), mk('longevity', { visibility: 'editors', note: 'Lived to 96' })] })
    const said = (a: Actor) => {
      const kinds = markerKinds(genogram.listMarkerKinds(a))
      const p = people.getGraph(a).persons.find((x) => x.id === id.dead)!
      const marks = chartMarks([p], new Map(kinds.map((k) => [k.id, k])), { markers: true, hidden: [] }).get(p.id) ?? []
      return markSpoken(markTip(p, marks, 'en'))
    }
    expect(said(owner)).toMatch(/Drank after the war/)
    expect(said(owner)).toMatch(/Lived to 96/)
    for (const a of [reader, guest]) {
      expect(said(a)).toBe('Patriarch, Family roles, Head of the house')
    }
  })
})

describe('found in review: nothing slips past the owner or a reader', () => {
  it('a deleted sensitive kind is not named in the history readers of its cards see', () => {
    const own = genogram.saveMarkerKind(editor, null, { label: 'Gambling debts' }).id
    const before = people.getGraph(owner).persons.find((p) => p.id === id.dead)!.markers!
    people.updatePerson(editor, id.dead, { markers: [...before, mk(own)] })
    genogram.deleteMarkerKind(editor, own)
    const seen = JSON.stringify(settings.listHistory(reader, 500))
    expect(seen).toContain('Oakfield')
    expect(seen).not.toContain('Gambling')
  })
  it('a marker of sexuality or gender identity cannot be added by anyone while the owner has them off, by API or agent', async () => {
    const { OPS } = await import('../lib/ops/registry')
    const { TOOLS } = await import('../lib/ops/tools')
    const listed = async () => JSON.stringify(await TOOLS.find((t) => t.name === 'list_markers')!.run(editor, {}))
    expect(genogram.identityMarkersOn()).toBe(false)
    expect(() => people.updatePerson(editor, id.dead, { markers: [mk('lgbtq')] })).toThrow(/owner/)
    expect(() => OPS.add_marker.prepare!(editor, { personId: id.dead, marker: { kind: 'transgender' } })).toThrow(/owner/)
    expect(await listed()).not.toMatch(/lgbtq|transgender/)
    genogram.setIdentityMarkers(owner, true)
    const keep = people.getGraph(owner).persons.find((p) => p.id === id.dead)!.markers!
    const held = mk('lgbtq')
    people.updatePerson(editor, id.dead, { markers: [...keep, held] })
    expect(await listed()).toMatch(/lgbtq/)
    genogram.setIdentityMarkers(owner, false)
    // One already on a card stays through the card's other edits.
    people.updatePerson(editor, id.dead, { markers: [...keep, held, mk('orphan')] })
    expect(kinds(owner, id.dead)).toContain('lgbtq')
    people.updatePerson(editor, id.dead, { markers: keep })
  })
  it('a merge keeps what only the dropped card says about the same marker, and the stricter visibility', async () => {
    const { mergePeople } = await import('../lib/ops/merge-people')
    const a = people.createPerson(owner, { givenName: 'Ira', surname: 'Vale', birthDate: '1900', deathDate: '1980', living: false, markers: [mk('matriarch', { visibility: 'readers' }), mk('orphan', { note: 'At six' })] }).id
    const b = people.createPerson(owner, { givenName: 'Ira', surname: 'Vale', birthDate: '1900', deathDate: '1980', living: false, markers: [mk('matriarch', { note: 'Ran the farm after 1946', source: 'Aunt', visibility: 'editors' }), mk('orphan', { note: 'At seven, in a letter' })] }).id
    const at = (pid: string) => people.getPersonRow(pid).updatedAt
    mergePeople(owner, { keepId: a, dropId: b, seen: { keep: at(a), drop: at(b) } })
    const got = people.getGraph(owner).persons.find((p) => p.id === a)!.markers!
    const mat = got.filter((m) => m.kind === 'matriarch')
    expect(mat).toHaveLength(1)
    expect(mat[0]).toMatchObject({ note: 'Ran the farm after 1946', source: 'Aunt', visibility: 'editors' })
    expect(got.filter((m) => m.kind === 'orphan').map((m) => m.note).sort()).toEqual(['At seven, in a letter', 'At six'])
  })
  it('a GEDCOM passed on with living relatives hidden keeps only what a reader may see', () => {
    people.updatePerson(owner, id.dead, { markers: [mk('patriarch', { note: 'open' }), mk('patriarch', { from: '1900', note: 'kept back', visibility: 'editors' }), mk('alcohol-misuse', { note: 'drank' })] })
    const passed = gedcom.exportGedcom(editor, true)
    expect(passed).toContain('open')
    expect(passed).not.toMatch(/kept back|drank|alcohol-misuse/)
    expect(gedcom.exportGedcom(editor, false)).not.toContain('drank')
    expect(gedcom.exportGedcom(editor, false, '5.5.1', true)).toMatch(/kept back[\s\S]*drank/)
  })
  it('a date with a line break in it cannot start a record of its own in a GEDCOM', async () => {
    const { parseGedcom } = await import('../lib/gedcom')
    people.updatePerson(owner, id.dead, { markers: [mk('patriarch', { from: '1930\n0 @I9@ INDI\n1 NAME Evil /Injected/' })] })
    const read = parseGedcom(gedcom.exportGedcom(owner, false)).persons
    expect(read.some((p) => p.surname === 'Injected')).toBe(false)
  })
  it('a file cannot open a sensitive kind to readers', () => {
    const file = ['0 HEAD', '1 GEDC', '2 VERS 5.5.1', '0 @I1@ INDI', '1 NAME Ugo /Fenn/', '1 DEAT Y', '1 _GENOGRAM Alcohol', '2 TYPE alcohol-misuse', '2 _VIS readers', '1 _GENOGRAM Patriarch', '2 TYPE patriarch', '2 _VIS readers', '0 TRLR'].join('\n')
    gedcom.importGedcom(editor, file)
    const ugo = people.getGraph(owner).persons.find((p) => p.givenName === 'Ugo')!
    expect(ugo.markers!.find((m) => m.kind === 'alcohol-misuse')!.visibility).toBeUndefined()
    expect(ugo.markers!.find((m) => m.kind === 'patriarch')!.visibility).toBe('readers')
    expect(kinds(reader, ugo.id)).toEqual(['patriarch'])
  })
})
