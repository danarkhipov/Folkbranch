/* eslint-disable @typescript-eslint/no-explicit-any -- tool answers are read as the JSON they are */
// Regressions found by acting as a model over MCP against a live instance (docs/AGENT-LIVE-PASS.md): each test is the
// call that went wrong, on the fixture family, with no network.
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { getDb, schema } from '../lib/db'
import { OpError, undo, type Actor } from '../lib/ops/core'
import { getPersonRow } from '../lib/ops/people'
import { withViewerDates } from '../lib/ops/settings'
import { toolsFor } from '../lib/ops/tools'
import { editor, loadFamily } from './fixture-family'
import { eq } from 'drizzle-orm'

let f: Awaited<ReturnType<typeof loadFamily>>
beforeAll(async () => { f = await loadFamily() })

const token = (over: Partial<Actor> = {}): Actor => ({ ...editor, tokenId: 't-live', review: false, trustBulk: true, ...over })
async function run(who: Actor, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const def = toolsFor(who, 'mcp').find((t) => t.name === name)
  if (!def) throw new OpError(403, `no tool ${name} for ${who.role}`)
  return withViewerDates(who.userId, async () => def.run(who, def.input.parse(args)))
}
const lastHistory = () => getDb().select().from(schema.history).all().sort((a, b) => a.at - b.at).at(-1)!
const factsOf = (id: string) => JSON.parse(getPersonRow(id).facts) as { id?: string; kind: string; date: string; place: string; note: string }[]

describe('the production build', () => {
  it('the tool list does not import a module that uses the browser\'s React hooks (it broke `next build`)', () => {
    // Any spelling of the path: the old one, the folder's, or the alias.
    for (const file of ['lib/ops/tools.ts', ...readdirSync('lib/ops/agent-tools').map((f) => `lib/ops/agent-tools/${f}`)]) expect(readFileSync(file, 'utf8'), file).not.toMatch(/from '[^']*map-layers'/)
    expect(readFileSync('lib/map/map-layers.ts', 'utf8')).toMatch(/useSyncExternalStore/)
  })
})

describe('facts: the ids a model is told to take from get_person', () => {
  it('get_person shows each fact\'s id, and a fact an older version saved without one can be changed and removed through it', async () => {
    // What the demo family and older cards hold: facts with no id of their own.
    getDb().update(schema.persons).set({ facts: JSON.stringify([{ kind: 'Служба', date: '1885', place: 'Тула', note: 'один' }, { kind: 'Служба', date: '1885', place: 'Тула', note: 'один' }, { kind: 'Работа', date: '1890', place: '', note: '' }]) }).where(eq(schema.persons.id, f.nikolai.id)).run()
    const shown = (await run(token(), 'get_person', { id: f.nikolai.id })).person.facts
    expect(shown).toHaveLength(3)
    expect(shown.every((x: any) => typeof x.id === 'string' && x.id.length > 0)).toBe(true)
    expect(new Set(shown.map((x: any) => x.id)).size).toBe(3)
    const target = shown[2]
    await run(token(), 'update_fact', { personId: f.nikolai.id, factId: target.id, patch: { date: '1891', note: 'кузнец' } })
    expect(factsOf(f.nikolai.id)).toMatchObject([{ note: 'один' }, { note: 'один' }, { kind: 'Работа', date: '1891', note: 'кузнец' }])
    // The stored shape is unchanged: no id is written into a fact that had none.
    expect(factsOf(f.nikolai.id)[2].id).toBeUndefined()
    const again = (await run(token(), 'get_person', { id: f.nikolai.id })).person.facts
    await run(token(), 'remove_fact', { personId: f.nikolai.id, factId: again[0].id })
    expect(factsOf(f.nikolai.id)).toHaveLength(2)
    expect(factsOf(f.nikolai.id)[1]).toMatchObject({ kind: 'Работа' })
  })

  it('a fact added through add_fact shows the id add_fact returned', async () => {
    const added = await run(token(), 'add_fact', { personId: f.ivan.id, fact: { kind: 'Move', date: '1931', place: 'Москва' } })
    const shown = (await run(token(), 'get_person', { id: f.ivan.id })).person.facts
    expect(shown.find((x: any) => x.id === added.factId)).toMatchObject({ kind: 'Move', date: '1931' })
  })
})

describe('history: one call of a token is one entry', () => {
  it('undoing a token\'s last change does not take its earlier changes to the same card along', async () => {
    const a = await run(token(), 'add_fact', { personId: f.pyotr.id, fact: { kind: 'Move', date: '1931', place: 'Москва' } })
    await run(token(), 'update_fact', { personId: f.pyotr.id, factId: a.factId, patch: { date: '1932' } })
    undo(token(), lastHistory().id, 'Undone')
    const left = factsOf(f.pyotr.id).find((x) => x.id === a.factId)
    expect(left).toMatchObject({ kind: 'Move', date: '1931' })
  })

  it('two tokens\' marker changes stay two entries', async () => {
    const before = getDb().select().from(schema.history).all().length
    await run(token(), 'add_marker', { personId: f.maria.id, marker: { kind: 'combat-veteran', from: '1914', to: '1918' } })
    await run(token(), 'add_marker', { personId: f.maria.id, marker: { kind: 'longevity' } })
    expect(getDb().select().from(schema.history).all().length).toBe(before + 2)
  })
})

describe('history: a fact change says which fact', () => {
  it('get_history names the fact that came, went or changed, so a model can pick the entry to undo', async () => {
    const a = await run(token(), 'add_fact', { personId: f.maria.id, fact: { kind: 'Move', date: '1931', place: 'Москва', note: 'из Костромы' } })
    const added = (await run(token(), 'get_history', { limit: 1 }))[0].details.find((d: any) => /Facts|Факты/.test(d.label))
    expect(added.after).toMatch(/Move.*1931.*Москва/)
    await run(token(), 'update_fact', { personId: f.maria.id, factId: a.factId, patch: { date: '1932' } })
    const changed = (await run(token(), 'get_history', { limit: 1 }))[0].details.find((d: any) => /Facts|Факты/.test(d.label))
    expect(changed.before).toMatch(/1931/)
    expect(changed.after).toMatch(/1932/)
    await run(token(), 'remove_fact', { personId: f.maria.id, factId: a.factId })
    const removed = (await run(token(), 'get_history', { limit: 1 }))[0].details.find((d: any) => /Facts|Факты/.test(d.label))
    expect(removed.before).toMatch(/Move.*1932/)
  })
})

describe('sources: where one is kept can be read back', () => {
  it('get_person shows the archive a source was added with', async () => {
    const archive = await run(token(), 'add_archive', { name: 'ГАКО' })
    const s = await run(token(), 'add_source', { personId: f.ivan.id, title: 'Метрическая книга', repositoryId: archive.id })
    const shown = (await run(token(), 'get_person', { id: f.ivan.id })).person.sources.find((x: any) => x.id === s.sourceId)
    expect(shown.repositoryId).toBe(archive.id)
  })
})

describe('dates that are not on the calendar', () => {
  it('are refused in a fact, a marker and a relationship line as they are on a card, in words', async () => {
    await expect(run(token(), 'add_fact', { personId: f.ivan.id, fact: { kind: 'Работа', date: '30 Feb 1930' } })).rejects.toThrow(/not a day on the calendar/)
    const ok = await run(token(), 'add_fact', { personId: f.ivan.id, fact: { kind: 'Работа', date: '1930' } })
    await expect(run(token(), 'update_fact', { personId: f.ivan.id, factId: ok.factId, patch: { date: '31.04.1930' } })).rejects.toThrow(/not a day on the calendar/)
    await expect(run(token(), 'add_fact_to_people', { personIds: [f.ivan.id], fact: { kind: 'Работа', date: '1930-02-30' } })).rejects.toThrow(/not a day on the calendar/)
    await expect(run(token(), 'add_marker', { personId: f.maria.id, marker: { kind: 'longevity', from: '30 Feb 1930' } })).rejects.toThrow(/not a day on the calendar/)
    await expect(run(token(), 'add_tie', { aId: f.ivan.id, bId: f.maria.id, kind: 'close', from: '30.02.1950' })).rejects.toThrow(/not a day on the calendar/)
    await run(token(), 'add_tie', { aId: f.ivan.id, bId: f.maria.id, kind: 'close', from: '29 Feb 1952' })
  })
})

describe('pages: what a link in the text points at', () => {
  it('a citation of a source, or a mention of a person, that is not in the archive is refused in words', async () => {
    const s = await run(token(), 'add_source', { personId: f.nikolai.id, title: 'Для страницы' })
    const page = await run(token(), 'create_page', { personId: f.nikolai.id, title: 'С источником', markdown: `Служил [метрика](source:${s.sourceId}) и жил рядом с [@Варварой](person:${f.varvara.id}).` })
    expect(page.id).toBeTruthy()
    await expect(run(token(), 'create_page', { personId: f.nikolai.id, title: 'x', markdown: 'Пишут [метрика](source:nosuch).' })).rejects.toThrow(/source nosuch/)
    await expect(run(token(), 'update_page', { id: page.id, markdown: 'Рядом [@Кто-то](person:nosuch).' })).rejects.toThrow(/person nosuch/)
  })
})

describe('errors that say where to look', () => {
  it('an unknown marker kind and an unknown relationship kind name the list that has the right ids', async () => {
    await expect(run(token(), 'add_marker', { personId: f.maria.id, marker: { kind: 'veteran' } })).rejects.toThrow(/list_markers/)
    await expect(run(token(), 'add_tie', { aId: f.ivan.id, bId: f.maria.id, kind: 'ссора' })).rejects.toThrow(/list_tie_kinds/)
  })

})
