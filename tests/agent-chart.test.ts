/* eslint-disable @typescript-eslint/no-explicit-any -- tool answers are read as the JSON they are */
// The chart, a card's events, the places and archives lists, and marker order: what an agent can change, that each
// change is one history entry that undo takes back exactly, and who may do it.
import { beforeAll, describe, expect, it } from 'vitest'
import { assistantActor } from '../lib/agent/agent'
import { getDb, schema } from '../lib/db'
import { OpError, undo, type Actor } from '../lib/ops/core'
import { getPersonRow } from '../lib/ops/people'
import { withViewerDates } from '../lib/ops/settings'
import { TOOLS, toolsFor } from '../lib/ops/tools'
import { editor, loadFamily, owner, reader, SECRETS } from './fixture-family'

let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })

const token = (over: Partial<Actor> = {}): Actor => ({ ...editor, tokenId: 't-direct', review: false, ...over })
const reviewed = token({ tokenId: 't-review', review: true })
const readerToken: Actor = { ...reader, tokenId: 't-reader', review: false }
async function run(who: Actor, name: string, args: Record<string, unknown> = {}, surface: 'mcp' | 'assistant' = who.tokenId ? 'mcp' : 'assistant'): Promise<any> {
  const a = surface === 'assistant' && !who.tokenId ? assistantActor(who) : who
  const def = toolsFor(a, surface).find((t) => t.name === name)
  if (!def) throw new OpError(403, `no tool ${name} for ${who.role}`)
  return withViewerDates(who.userId, async () => def.run(a, def.input.parse(args)))
}
/** The rows that matter, as one comparable text. */
const stable = (x: unknown) => JSON.stringify(x, (k, v) => (k === 'updatedAt' ? undefined : v))
const lastHistory = () => getDb().select().from(schema.history).all().sort((a, b) => a.at - b.at).at(-1)!
const facts = (id: string) => JSON.parse(getPersonRow(id).facts) as { id: string; kind: string; date: string; place: string; note: string }[]
const byId = <T extends { id: string }>(rows: T[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id))
const snapshot = () => stable({ p: byId(getDb().select().from(schema.persons).all()), v: byId(getDb().select().from(schema.views).all()), pl: byId(getDb().select().from(schema.places).all()), r: byId(getDb().select().from(schema.repositories).all()) })

describe('events on a card', () => {
  it('one fact is changed, kept next to the others, and the change is undone exactly', async () => {
    const before = snapshot()
    const added = await run(owner, 'add_fact', { personId: f.ivan.id, fact: { kind: 'Переезд', date: '1921', place: 'Тула', note: 'с семьёй' } })
    const other = await run(owner, 'add_fact', { personId: f.ivan.id, fact: { kind: 'Работа', date: '1925' } })
    const mid = snapshot()
    await run(owner, 'update_fact', { personId: f.ivan.id, factId: added.factId, patch: { date: '1922-05', note: '' } })
    const now = facts(f.ivan.id)
    expect(now.find((x) => x.id === added.factId)).toMatchObject({ kind: 'Переезд', date: '1922-05', place: 'Тула', note: '' })
    expect(now.find((x) => x.id === other.factId)).toMatchObject({ kind: 'Работа', date: '1925' })
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(mid)
    await run(owner, 'remove_fact', { personId: f.ivan.id, factId: added.factId })
    expect(facts(f.ivan.id).some((x) => x.id === added.factId)).toBe(false)
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(mid)
    expect(before).not.toBe(mid)
  })

  it('a date written in the person\'s format is stored in the canonical form', async () => {
    const added = await run(owner, 'add_fact', { personId: f.ivan.id, fact: { kind: 'Служба', date: '1930' } })
    await run(owner, 'update_fact', { personId: f.ivan.id, factId: added.factId, patch: { date: '12 марта 1931' } })
    expect(facts(f.ivan.id).find((x) => x.id === added.factId)!.date).toBe('1931-03-12')
  })

  it('refuses nothing-to-change, an unknown fact and a person who is not there, in words', async () => {
    await expect(run(owner, 'update_fact', { personId: f.ivan.id, factId: 'x', patch: {} })).rejects.toThrow(/nothing to change/)
    await expect(run(owner, 'update_fact', { personId: f.ivan.id, factId: 'nope', patch: { note: 'a' } })).rejects.toThrow(/fact nope not found/)
    await expect(run(owner, 'remove_fact', { personId: 'ghost', factId: 'nope' })).rejects.toThrow(/not found/)
    await expect(run(owner, 'update_fact', { personId: f.ivan.id, factId: 'x', patch: { kind: '' } })).rejects.toThrow()
  })

  it('a token whose edits are reviewed only queues it; a reader token never sees the tool', async () => {
    const before = snapshot()
    const added = await run(owner, 'add_fact', { personId: f.ivan.id, fact: { kind: 'Награда' } })
    const mid = snapshot()
    const r = await run(reviewed, 'update_fact', { personId: f.ivan.id, factId: added.factId, patch: { note: 'тайно' } })
    expect(r.status).toBe('pending_review')
    expect(snapshot()).toBe(mid)
    expect(toolsFor(readerToken, 'mcp').some((t) => /^(update_fact|remove_fact|create_view|delete_place|add_archive|reorder_markers)$/.test(t.name))).toBe(false)
    expect(before).not.toBe(mid)
  })

  it('a hidden person\'s facts cannot be changed or probed by id', async () => {
    const fact = await run(owner, 'add_fact', { personId: f.living.id, fact: { kind: 'Тайнопись' } })
    // A reader may not write at all; an assistant acting for a reader is refused as well.
    await expect(run(reader, 'update_fact', { personId: f.living.id, factId: fact.factId, patch: { note: 'x' } })).rejects.toThrow()
  })
})

describe('the chart: saved views and cards placed by hand', () => {
  it('a view is saved, listed and deleted, each as one entry that undo reverses', async () => {
    const before = snapshot()
    const made = await run(owner, 'create_view', { name: 'Ветка Ивана', scope: 'hourglass', focusId: f.ivan.id, collapsed: [f.pyotr.id], pins: { [f.maria.id]: -32 } })
    const listed = await run(owner, 'list_views')
    expect(listed.find((v: any) => v.id === made.id)).toMatchObject({ name: 'Ветка Ивана', scope: 'hourglass', focusId: f.ivan.id, collapsed: [f.pyotr.id], pins: { [f.maria.id]: -32 } })
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(before)
    const again = await run(owner, 'create_view', { name: 'Ещё', scope: 'all' })
    const mid = snapshot()
    await run(owner, 'delete_view', { id: again.id })
    expect((await run(owner, 'list_views')).some((v: any) => v.id === again.id)).toBe(false)
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(mid)
  })

  it('a saved view is renamed and pointed at another person; the cards placed by hand and the rest stay; undo reverses it', async () => {
    const made = await run(owner, 'create_view', { name: 'Старое имя', scope: 'descendants', focusId: f.ivan.id, collapsed: [f.pyotr.id] })
    await run(owner, 'set_card_position', { personId: f.maria.id, x: 33, viewId: made.id })
    const mid = snapshot()
    await run(owner, 'update_view', { id: made.id, patch: { name: 'Новое имя', focusId: f.nikolai.id } })
    expect((await run(owner, 'list_views')).find((v: any) => v.id === made.id)).toMatchObject({ name: 'Новое имя', scope: 'descendants', focusId: f.nikolai.id, collapsed: [f.pyotr.id], pins: { [f.maria.id]: 33 } })
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(mid)
    await expect(run(owner, 'update_view', { id: made.id, patch: {} })).rejects.toThrow(/nothing to change/)
    await expect(run(owner, 'update_view', { id: made.id, patch: { focusId: null } })).rejects.toThrow(/нужно выбрать/)
    await expect(run(owner, 'update_view', { id: made.id, patch: { focusId: 'ghost' } })).rejects.toThrow(/not found/)
    await expect(run(owner, 'update_view', { id: 'ghost', patch: { name: 'x' } })).rejects.toThrow(/not found/)
    await expect(run(owner, 'update_view', { id: 'main', patch: { name: 'x' } })).rejects.toThrow(/main chart/)
    expect((await run(reviewed, 'update_view', { id: made.id, patch: { name: 'Чужое' } })).status).toBe('pending_review')
    expect(snapshot()).toBe(mid)
  })

  it('a branch needs a person, ids must exist, and the main chart stays', async () => {
    await expect(run(owner, 'create_view', { name: 'x', scope: 'ancestors' })).rejects.toThrow(/нужно выбрать/)
    await expect(run(owner, 'create_view', { name: 'x', pins: { ghost: 1 } })).rejects.toThrow(/not found/)
    await expect(run(owner, 'create_view', { name: 'x', pins: { [f.ivan.id]: 100001 } })).rejects.toThrow()
    await expect(run(owner, 'create_view', { name: 'x', scope: 'near', focusId: 'ghost' })).rejects.toThrow(/not found/)
    await expect(run(owner, 'create_view', { name: 'x', scope: 'all', collapsed: ['ghost'] })).rejects.toThrow(/not found/)
    await expect(run(owner, 'delete_view', { id: 'main' })).rejects.toThrow(/cannot be deleted/)
    await expect(run(owner, 'delete_view', { id: 'ghost' })).rejects.toThrow(/not found/)
  })

  it('a card is placed, put back, and all cards are put back in place, each undoable', async () => {
    const clean = snapshot()
    await run(owner, 'set_card_position', { personId: f.ivan.id, x: 240 })
    await run(owner, 'set_card_position', { personId: f.maria.id, x: -80 })
    expect((await run(owner, 'list_views')).find((v: any) => v.id === 'main').pins).toEqual({ [f.ivan.id]: 240, [f.maria.id]: -80 })
    await run(owner, 'set_card_position', { personId: f.maria.id, x: null })
    expect((await run(owner, 'list_views')).find((v: any) => v.id === 'main').pins).toEqual({ [f.ivan.id]: 240 })
    const placed = snapshot()
    await run(owner, 'reset_card_positions', {})
    expect((await run(owner, 'list_views')).find((v: any) => v.id === 'main').pins).toEqual({})
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(placed)
    expect(placed).not.toBe(clean)
    await run(owner, 'reset_card_positions', {})
  })

  it('x is a finite number in a sane range, the person and the view exist', async () => {
    for (const x of [1e9, -1e9]) await expect(run(owner, 'set_card_position', { personId: f.ivan.id, x })).rejects.toThrow(/between/)
    await expect(run(owner, 'set_card_position', { personId: 'ghost', x: 1 })).rejects.toThrow(/not found/)
    await expect(run(owner, 'set_card_position', { personId: f.ivan.id, x: 1, viewId: 'ghost' })).rejects.toThrow(/not found/)
    expect(() => TOOLS.find((t) => t.name === 'set_card_position')!.input.parse({ personId: f.ivan.id, x: NaN })).toThrow()
  })

  it('a reader is not shown a view built around, or a card pinned for, someone hidden', async () => {
    await run(owner, 'create_view', { name: 'Секрет', scope: 'near', focusId: f.living.id })
    await run(owner, 'set_card_position', { personId: f.living.id, x: 55 })
    const mine = await run(reader, 'list_views')
    expect(JSON.stringify(mine)).not.toContain(f.living.id)
    expect(JSON.stringify(mine)).not.toContain('Секрет')
    for (const w of SECRETS) expect(JSON.stringify(mine)).not.toContain(w)
    const seen = await run(owner, 'list_views')
    expect(JSON.stringify(seen)).toContain(f.living.id)
  })

  it('a reviewed token queues view changes; a reader token cannot change any', async () => {
    const before = snapshot()
    expect((await run(reviewed, 'create_view', { name: 'Черновик', scope: 'all' })).status).toBe('pending_review')
    expect(snapshot()).toBe(before)
    expect(toolsFor(readerToken, 'mcp').some((t) => t.name === 'create_view')).toBe(false)
    expect(toolsFor(readerToken, 'mcp').some((t) => t.name === 'list_views')).toBe(true)
  })
})

describe('places and the list of archives', () => {
  it('a place is deleted with what is inside moved up, and one undo brings it back', async () => {
    const parent = await run(owner, 'create_place', { name: 'Губерния А', kind: 'Губерния' })
    const child = await run(owner, 'create_place', { name: 'Село Б', kind: 'Деревня', parentId: parent.id })
    const mid = snapshot()
    await run(owner, 'delete_place', { id: parent.id })
    expect(getDb().select().from(schema.places).all().find((p) => p.id === child.id)!.parentId).toBeNull()
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(mid)
    await expect(run(owner, 'delete_place', { id: 'ghost' })).rejects.toThrow(/not found/)
  })

  it('an archive is added, linked from a source, changed and deleted', async () => {
    const before = snapshot()
    const a = await run(owner, 'add_archive', { name: 'ГАТО', address: 'Тверь' })
    expect((await run(owner, 'list_archives')).find((r: any) => r.id === a.id)).toMatchObject({ name: 'ГАТО', address: 'Тверь' })
    await run(owner, 'update_archive', { id: a.id, patch: { url: 'https://example.org' } })
    expect((await run(owner, 'list_archives')).find((r: any) => r.id === a.id)).toMatchObject({ name: 'ГАТО', address: 'Тверь', url: 'https://example.org' })
    const s = await run(owner, 'add_source', { personId: f.ivan.id, title: 'Метрика', repositoryId: a.id })
    expect(JSON.parse(getPersonRow(f.ivan.id).sources).find((x: any) => x.id === s.sourceId).repositoryId).toBe(a.id)
    await expect(run(owner, 'add_source', { personId: f.ivan.id, title: 'x', repositoryId: 'ghost' })).rejects.toThrow(/archive ghost not found/)
    await run(owner, 'delete_archive', { id: a.id })
    expect((await run(owner, 'list_archives')).some((r: any) => r.id === a.id)).toBe(false)
    await expect(run(owner, 'update_archive', { id: 'ghost', patch: { name: 'x' } })).rejects.toThrow(/not found/)
    await expect(run(owner, 'update_archive', { id: a.id, patch: {} })).rejects.toThrow(/nothing to change/)
    expect(before).not.toBe(snapshot())
  })
})

describe('markers: order', () => {
  it('a card\'s markers are put in a new order, and only a full list of its own markers is accepted', async () => {
    const one = await run(owner, 'add_marker', { personId: f.maria.id, marker: { kind: 'patriarch' } })
    const two = await run(owner, 'add_marker', { personId: f.maria.id, marker: { kind: 'emigrant' } })
    const mid = snapshot()
    await run(owner, 'reorder_markers', { personId: f.maria.id, markerIds: [two.markerId, one.markerId] })
    expect(JSON.parse(getPersonRow(f.maria.id).markers).map((m: any) => m.id)).toEqual([two.markerId, one.markerId])
    undo(owner, lastHistory().id, 'Undone')
    expect(snapshot()).toBe(mid)
    for (const ids of [[one.markerId], [one.markerId, one.markerId], [one.markerId, 'ghost'], [one.markerId, two.markerId, 'extra']])
      await expect(run(owner, 'reorder_markers', { personId: f.maria.id, markerIds: ids })).rejects.toThrow(/each of the person's 2 markers once/)
  })

  it('the archive\'s own kinds are put in a new order; a catalogue kind is not one of them', async () => {
    const a = await run(owner, 'create_marker_kind', { label: 'Первый' })
    const b = await run(owner, 'create_marker_kind', { label: 'Второй' })
    await run(owner, 'reorder_marker_kinds', { ids: [b.id, a.id] })
    const order = getDb().select().from(schema.markerKinds).all().filter((k) => !k.builtin).sort((x, y) => x.position - y.position).map((k) => k.id)
    expect(order.indexOf(b.id)).toBeLessThan(order.indexOf(a.id))
    await expect(run(owner, 'reorder_marker_kinds', { ids: ['patriarch'] })).rejects.toThrow(/not one of the archive's own kinds/)
  })
})

describe('what the chart and the map draw', () => {
  it('answer with exactly what the screen applies, and refuse an unknown part', async () => {
    expect(await run(owner, 'set_chart_layers', { markers: false, rowYears: true, hiddenCategories: ['health', 'health'] })).toEqual({ markers: false, rowYears: true, hidden: ['health'] })
    expect(await run(owner, 'set_map_layers', { routes: 'all', hiddenKinds: ['work'] })).toEqual({ routes: 'all', hidden: ['work'] })
    await expect(run(owner, 'set_chart_layers', { hiddenCategories: ['nonsense'] })).rejects.toThrow(/unknown marker category/)
    expect(() => TOOLS.find((t) => t.name === 'set_chart_layers')!.input.parse({})).toThrow()
    expect(() => TOOLS.find((t) => t.name === 'set_map_layers')!.input.parse({ hiddenKinds: ['teleport'] })).toThrow()
    expect(() => TOOLS.find((t) => t.name === 'set_map_layers')!.input.parse({ extra: 1, people: true })).toThrow()
  })
  it('exist only for the assistant: a token has no screen to change', () => {
    expect(toolsFor(token(), 'mcp').some((t) => /^set_(chart|map)_layers$/.test(t.name))).toBe(false)
  })
})
