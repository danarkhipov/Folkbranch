/* eslint-disable @typescript-eslint/no-explicit-any -- tool answers are read as the JSON they are */
// The display format of dates is a setting (the archive's, and each person's own), and nothing an agent does changes with
// it: the assistant, an MCP token and a REST token take and return ISO under every setting. What the server writes for
// people (history, confirmations, the review queue) reads in the format of the person it is for. A typed date is read in
// that person's order, and one that could be two days is refused, never guessed.
import { admit } from '../lib/api/route-primitives'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { MockLanguageModelV4 } from 'ai/test'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { accessRoutes } from '../lib/api/routes/access'
import { familyRoutes } from '../lib/api/routes/family'
import { assistantActor, buildAgent, datesSituation } from '../lib/agent/agent'
import { DATE_FORMATS, type DateFormat } from '../lib/dates-format'
import { buildMcpServer } from '../lib/mcp'
import { getSetting, setSetting } from '../lib/ops/app-config'
import { type Actor } from '../lib/ops/core'
import { getGraph } from '../lib/ops/people'
import { describeOp, dispatch, listProposals, myProposals } from '../lib/ops/proposals'
import { archiveDateFormat, effectiveDateFormat, listHistory, personalDateFormat, setPersonalDateFormat, withViewerDates } from '../lib/ops/settings'
import * as tokens from '../lib/ops/tokens'
import { TOOLS } from '../lib/ops/tools'

const owner: Actor = { userId: 'o', name: 'Owner Person', role: 'owner', personId: null }
const reader: Actor = { userId: 'r', name: 'Reader Person', role: 'reader', personId: null }
const token = (role: 'reader' | 'editor', review: boolean) => tokens.actorFromToken(tokens.createToken(owner, { name: `dates-${role}-${review}-${Math.random()}`, role, review }).token)!
const direct = token('editor', false)
const queued = token('editor', true)
const tool = (name: string) => TOOLS.find((t) => t.name === name)!
/** As a token calls it: the tool's own run with its schema, answered in the format of the person the token belongs to. */
const run = (a: Actor, name: string, args: Record<string, unknown> = {}) => withViewerDates(a.userId, async () => tool(name).run(a, tool(name).input.parse(args))) as Promise<any>
let seq = 0
const fresh = () => `Дата${++seq}`
const make = async (extra: Record<string, unknown> = {}) => (await run(direct, 'create_person', { person: { givenName: fresh(), surname: 'Форматов', sex: 'M', ...extra } })) as { id: string }
const person = async (id: string) => (await run(direct, 'get_person', { id })).person

beforeEach(() => { setSetting('dateFormat', 'auto'); setSetting('language', 'ru') })
beforeAll(() => { setSetting('familyName', 'Форматовы') })

describe('the setting', () => {
  it('has the archive\'s choice and a person\'s own, and the person\'s wins', () => {
    expect(archiveDateFormat()).toBe('auto')
    expect(effectiveDateFormat('o')).toBe('auto')
    setSetting('dateFormat', 'iso')
    expect(effectiveDateFormat('o')).toBe('iso')
    setPersonalDateFormat('o', 'mdy-slash')
    expect(effectiveDateFormat('o')).toBe('mdy-slash')
    expect(effectiveDateFormat('someone-else')).toBe('iso')
    setPersonalDateFormat('o', null)
    expect(personalDateFormat('o')).toBeNull()
    expect(effectiveDateFormat('o')).toBe('iso')
  })
  it('ignores a value it does not know and a person nobody knows', () => {
    setSetting('dateFormat', 'yyyy')
    expect(archiveDateFormat()).toBe('auto')
    expect(effectiveDateFormat(null)).toBe('auto')
    expect(effectiveDateFormat(undefined)).toBe('auto')
  })
  it('is read and changed through the settings routes: the owner alone changes the archive\'s, anyone changes their own', async () => {
    const get = accessRoutes.find((r) => r.method === 'GET' && r.path === 'settings')!
    const patch = accessRoutes.find((r) => r.method === 'PATCH' && r.path === 'settings')!
    const mine = familyRoutes.find((r) => r.method === 'PUT' && r.path === 'me/date-format')!
    const call = async (route: typeof get, actor: Actor, body: unknown = null) => { admit(actor, route); return route.handler({ actor, params: {}, req: new Request('http://localhost/x'), query: new URLSearchParams(), body: async () => body }) as Promise<any> }
    await call(patch, owner, { dateFormat: 'dmy-slash' })
    expect(getSetting('dateFormat')).toBe('dmy-slash')
    await expect(call(patch, reader, { dateFormat: 'iso' })).rejects.toThrow()
    await expect(call(patch, owner, { dateFormat: 'DD/MM' })).rejects.toThrow()
    await call(mine, reader, { format: 'iso' })
    expect(await call(get, reader)).toMatchObject({ dateFormat: 'dmy-slash', myDateFormat: 'iso' })
    expect(await call(get, owner)).toMatchObject({ dateFormat: 'dmy-slash', myDateFormat: null })
    await call(mine, reader, { format: null })
    expect(await call(get, reader)).toMatchObject({ myDateFormat: null })
    await expect(call(mine, reader, { format: 'sideways' })).rejects.toThrow()
  })
  it('a reader\'s own choice does not touch anyone else\'s, and it stays', () => {
    setSetting('dateFormat', 'dmy-dot')
    setPersonalDateFormat('r', 'iso')
    expect(effectiveDateFormat('r')).toBe('iso')
    expect(effectiveDateFormat('o')).toBe('dmy-dot')
    expect(effectiveDateFormat(direct.userId)).toBe('dmy-dot')
    expect(getSetting('dateFormat:r')).toBe('iso')
    setPersonalDateFormat('r', null)
  })
})

describe.each(DATE_FORMATS)('under the format %s', (format) => {
  beforeEach(() => { setSetting('dateFormat', format) })

  it('tools take and return ISO: a card, a fact, a version, a union, a marker, a tie, a chronicle entry', async () => {
    const a = await make({ birthDate: '1970-08-23', deathDate: '2020-02' })
    const read = await person(a.id)
    expect([read.birthDate, read.deathDate]).toEqual(['1970-08-23', '2020-02'])
    await run(direct, 'add_fact', { personId: a.id, fact: { kind: 'Occupation', date: '1995-05-04', place: '', note: '' } })
    await run(direct, 'update_person', { id: a.id, patch: { birthDate: '~1970-08' } })
    expect((await person(a.id)).facts.map((f: any) => f.date)).toContain('1995-05-04')
    expect((await person(a.id)).birthDate).toBe('~1970-08')
    const b = await make({})
    await run(direct, 'add_version', { personId: b.id, field: 'birthDate', value: '1972-06-07', source: { title: 'Метрика' } })
    expect((await person(b.id)).birthDate).toBe('1972-06-07')
    await run(direct, 'create_person', { person: { givenName: fresh(), surname: 'Форматова', sex: 'F' }, relation: { type: 'spouse', to: a.id, startDate: '1995-05-04' } })
    const family = (await run(direct, 'get_person', { id: a.id }))
    expect(family.unions[0].startDate).toBe('1995-05-04')
    await run(direct, 'add_marker', { personId: a.id, marker: { kind: 'patriarch', from: '1990-01-02', to: '2000' } })
    expect(((await person(a.id)).markers ?? []).map((m: any) => [m.from, m.to])).toContainEqual(['1990-01-02', '2000'])
    await run(direct, 'add_tie', { aId: a.id, bId: b.id, kind: 'distant', from: '2001-03-04', to: '2005' })
    const ties = (await run(direct, 'get_person', { id: a.id })).ties
    expect(JSON.stringify(ties)).toContain('2001-03-04')
    const key = `entry-${format}`
    const entry = (await run(direct, 'chronicle_put', { key, entry: { from: '1856-07-17', to: '1859-04-01', lead: true, title: { en: 'A war in the hills' }, body: { en: 'General history.' } } }))
    expect(entry).toBeTruthy()
    const listed = await run(direct, 'list_chronicle', { key })
    expect(JSON.stringify(listed)).toContain('1856-07-17')
  })

  it('a search and a list say the years in ISO', async () => {
    const name = fresh()
    const a = await make({ givenName: name, birthDate: '1970-08-23' })
    const found = await run(direct, 'search_people', { query: name })
    const row = found.find((r: any) => r.id === a.id)
    expect(row.years).toMatch(/^1970-08-23 – /)
    expect(JSON.stringify(found)).not.toMatch(/\d\d\.\d\d\.\d{4}|\d\d\/\d\d\/\d{4}/)
  })

  it('an MCP token gets ISO in the answer, whatever its person reads', async () => {
    setPersonalDateFormat(direct.userId, format === 'dmy-dot' ? 'mdy-slash' : 'dmy-dot')
    const a = await make({ birthDate: '1970-08-23' })
    const [x, y] = InMemoryTransport.createLinkedPair()
    await withViewerDates(direct.userId, async () => { await buildMcpServer(direct).connect(y) })
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(x)
    const text = (await withViewerDates(direct.userId, () => client.callTool({ name: 'get_person', arguments: { id: a.id } }))) as { content: { text: string }[] }
    const body = JSON.parse(text.content[0].text)
    expect(body.person.birthDate).toBe('1970-08-23')
    setPersonalDateFormat(direct.userId, null)
  })

  it('the overview tells an agent how the person reads dates, and that the tools take ISO', async () => {
    const overview = await run(direct, 'get_overview')
    expect(overview.dates.tools).toMatch(/ISO/)
    expect(overview.dates.format).toBe(format === 'auto' ? 'DD.MM.YYYY' : { 'dmy-dot': 'DD.MM.YYYY', 'dmy-slash': 'DD/MM/YYYY', 'mdy-slash': 'MM/DD/YYYY', iso: 'YYYY-MM-DD', long: 'D MMMM YYYY' }[format as Exclude<DateFormat, 'auto'>])
    expect(overview.dates.order).toBe(format === 'mdy-slash' ? 'month-first' : format === 'dmy-dot' || format === 'dmy-slash' || format === 'auto' ? 'day-first' : 'unstated')
  })

  it('the assistant is told, in its own context, how this person reads dates and to convert before calling a tool', () => {
    const parts = (buildAgent(assistantActor(owner), { model: new MockLanguageModelV4() }) as any).settings.instructions.map((i: any) => i.content) as string[]
    expect(parts[1]).toContain(datesSituation(owner.userId))
    expect(parts[1]).toMatch(/Dates: this person reads and writes them as /)
    expect(parts[1]).toContain('Tools take and return ISO')
    expect(parts[1]).toContain('ask which day they mean')
  })

  it('what the server writes for the person reads in their format: the history and the confirmation', async () => {
    const a = await make({ birthDate: '1970-08-23' })
    await run(direct, 'update_person', { id: a.id, patch: { birthDate: '1971-09-24' } })
    const shown = (userId: string) => withViewerDates(userId, () => JSON.stringify(listHistory(owner, 5)))
    const want = { auto: ['23.08.1970', '24.09.1971'], 'dmy-dot': ['23.08.1970', '24.09.1971'], 'dmy-slash': ['23/08/1970', '24/09/1971'], 'mdy-slash': ['08/23/1970', '09/24/1971'], iso: ['1970-08-23', '1971-09-24'], long: ['23 августа 1970', '24 сентября 1971'] }[format]
    for (const w of want) expect(shown('o'), w).toContain(w)
    const said = withViewerDates('o', () => describeOp(owner, 'create_person', { person: { givenName: 'Новый', surname: 'Форматов', birthDate: '1970-08-23' } }))
    expect(said).toContain(want[0])
  })

  it('a date typed in the person\'s order reaches the archive as ISO, and one that could be two days is asked about', async () => {
    const typed = '03/04/1970'
    const attempt = () => make({ birthDate: typed })
    if (format === 'dmy-slash' || format === 'auto') expect((await person((await attempt()).id)).birthDate).toBe('1970-04-03')
    else if (format === 'mdy-slash') expect((await person((await attempt()).id)).birthDate).toBe('1970-03-04')
    else if (format === 'dmy-dot') expect((await person((await attempt()).id)).birthDate).toBe('1970-04-03')
    else await expect(attempt()).rejects.toThrow(/ambiguous date "03\/04\/1970".*1970-04-03 or 1970-03-04.*Ask the person/)
    // A day above 12 is one day in any format.
    expect((await person((await make({ birthDate: '23/08/1970' })).id)).birthDate).toBe('1970-08-23')
  })
})

describe('typed dates in every field an agent writes', () => {
  beforeEach(() => { setSetting('dateFormat', 'mdy-slash') })
  it('reads them all in the person\'s order: card, fact, version, union, marker, tie, chronicle', async () => {
    const a = await make({ birthDate: '08/23/1970' })
    expect((await person(a.id)).birthDate).toBe('1970-08-23')
    await run(direct, 'add_fact', { personId: a.id, fact: { kind: 'Move', date: '5/4/1995', place: '', note: '' } })
    expect((await person(a.id)).facts.map((f: any) => f.date)).toContain('1995-05-04')
    const c = await make({})
    await run(direct, 'add_version', { personId: c.id, field: 'birthDate', value: '12/31/1972', source: { title: 'Метрика' } })
    expect((await person(c.id)).birthDate).toBe('1972-12-31')
    await run(direct, 'create_person', { person: { givenName: fresh(), surname: 'Форматова', sex: 'F' }, relation: { type: 'spouse', to: a.id, startDate: '6/1/1995' } })
    expect((await run(direct, 'get_person', { id: a.id })).unions[0].startDate).toBe('1995-06-01')
    await run(direct, 'add_marker', { personId: a.id, marker: { kind: 'patriarch', from: '1/2/1990' } })
    expect(((await person(a.id)).markers ?? []).map((m: any) => m.from)).toContain('1990-01-02')
    await run(direct, 'chronicle_put', { key: 'typed-entry', entry: { from: '7/17/1856', title: { en: 'Typed' }, body: { en: 'x' } } })
    expect(JSON.stringify(await run(direct, 'list_chronicle', { key: 'typed-entry' }))).toContain('1856-07-17')
  })
  it('refuses an ambiguous one in a list of changes too, naming the field, and changes nothing', async () => {
    setSetting('dateFormat', 'iso')
    const a = await make({ birthDate: '1970' })
    await expect(run(direct, 'update_people', { changes: [{ id: a.id, patch: { birthDate: '01/02/1971' } }] })).rejects.toThrow(/ambiguous date "01\/02\/1971" in birthDate/)
    expect((await person(a.id)).birthDate).toBe('1970')
  })
  it('leaves free text and the older dotted form as they were written', async () => {
    const a = await make({ birthDate: '1883 or 1886', deathDate: '12.03.1950' })
    const read = await person(a.id)
    expect([read.birthDate, read.deathDate]).toEqual(['1883 or 1886', '12.03.1950'])
  })
  it('does not take an id for a date', async () => {
    const a = await make({ birthDate: '1970' })
    const child = await run(direct, 'create_person', { person: { givenName: fresh(), surname: 'Форматов', sex: 'M' }, relation: { type: 'son', to: a.id } })
    expect(child.id).toBeTruthy()
    expect(getGraph(owner).parentChild.some((l) => l.parentId === a.id && l.childId === child.id)).toBe(true)
  })
})

describe('the review queue', () => {
  it('shows a draft in the format of whoever reads it, and an agent\'s own list in ISO', async () => {
    setSetting('dateFormat', 'dmy-slash')
    setPersonalDateFormat('o', 'dmy-dot')
    const a = await make({ birthDate: '1970' })
    await run(queued, 'update_person', { id: a.id, patch: { birthDate: '1970-08-23' } })
    await run(queued, 'add_fact', { personId: a.id, fact: { kind: 'Move', date: '1995-05-04', place: '', note: '' } })
    const mine = JSON.stringify(myProposals(queued))
    expect(mine).toContain('1995-05-04')
    const seen = withViewerDates('o', () => JSON.stringify(listProposals(owner)))
    expect(seen).toContain('04.05.1995')
    expect(seen).not.toContain('1995-05-04')
    setPersonalDateFormat('o', null)
    const other = withViewerDates('o', () => JSON.stringify(listProposals(owner)))
    expect(other).toContain('04/05/1995')
  })
})

describe('the guide and the instructions', () => {
  it('the guide has a Dates section: ISO in tools, a setting on the screen, an ambiguity to ask about', async () => {
    const { AGENT_GUIDE } = await import('../lib/ops/agent-guide-text')
    expect(AGENT_GUIDE).toMatch(/### Dates/)
    expect(AGENT_GUIDE).toMatch(/get_overview.*dates/s)
    expect(AGENT_GUIDE).toMatch(/ambiguous/)
  })
  it('the assistant\'s settings tools show and change the archive\'s format, and the person\'s own is only read', async () => {
    const asOwner = assistantActor(owner)
    setPersonalDateFormat('o', 'iso')
    const got = await tool('get_settings').run(asOwner, {}) as any
    expect(got).toMatchObject({ dateFormat: 'auto', myDateFormat: 'iso' })
    await tool('update_settings').run(asOwner, tool('update_settings').input.parse({ dateFormat: 'dmy-slash' }))
    expect(archiveDateFormat()).toBe('dmy-slash')
    expect(Object.keys((tool('update_settings').input as any).shape)).not.toContain('myDateFormat')
    setPersonalDateFormat('o', null)
  })
})

// A direct dispatch is what the screen's own routes use: the format settles the same way there.
describe('dispatch', () => {
  it('reads a typed date for a person whose own format differs from the archive\'s', async () => {
    setSetting('dateFormat', 'dmy-slash')
    setPersonalDateFormat(direct.userId, 'mdy-slash')
    const created = await withViewerDates(direct.userId, () => dispatch(direct, 'create_person', { person: { givenName: fresh(), surname: 'Форматов', sex: 'M', birthDate: '03/04/1970' } })) as any
    expect((await person(created.id)).birthDate).toBe('1970-03-04')
    setPersonalDateFormat(direct.userId, null)
    const second = await withViewerDates(direct.userId, () => dispatch(direct, 'create_person', { person: { givenName: fresh(), surname: 'Форматов', sex: 'M', birthDate: '03/04/1970' } })) as any
    expect((await person(second.id)).birthDate).toBe('1970-04-03')
  })
})
