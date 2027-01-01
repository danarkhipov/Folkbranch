// The chronicle: dates, blends, the store, and above all who gets what. Invented people and places only.
import { may } from '../lib/access/policy'
import { forPrograms } from '../lib/api/route-primitives'
import { eq, inArray } from 'drizzle-orm'
import Database from 'better-sqlite3'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDb, schema } from '../lib/db'
import { activeAt, activeIn, around, chronicleRange, endOfDate, entryBounds, entryFade, entryMoment, formatSpan, LANGS, parseDate, pickText, spanYears, textLanguage, topEntry, zoneBlend, type Shape, type Stage, type Zone } from '../lib/chronicle'
import { chronicleRoutes } from '../lib/api/routes/chronicle'
import { openApi } from '../lib/api/router'
import { undo, withHistoryScope, type Actor } from '../lib/ops/core'
import * as chronicle from '../lib/ops/chronicle'
import * as people from '../lib/ops/people'
import * as places from '../lib/ops/places'
import { mergePeople } from '../lib/ops/merge-people'
import { join, leave, type LiveClient } from '../lib/live'
import { acceptProposal, dispatch } from '../lib/ops/proposals'
import { createShare, guestFromCookie, openShare } from '../lib/ops/share'
import * as tokens from '../lib/ops/tokens'
import * as views from '../lib/ops/views'

const owner: Actor = { userId: 'o', name: 'Owner Person', role: 'owner', personId: null }
const editor: Actor = { userId: 'e', name: 'Editor Person', role: 'editor', personId: null }
const readerCookie: Actor = { userId: 'r', name: 'Reader Person', role: 'reader', personId: null }
const token = (role: 'reader' | 'editor', review = true) => tokens.actorFromToken(tokens.createToken(owner, { name: `chron-${role}-${review}-${Math.random()}`, role, review }).token)!
const guestOf = (tok: string) => guestFromCookie(openShare(tok, undefined).cookie)!

let grandpa: string, father: string, aunt: string, living: string, hush: string, stranger: string
let town: string, port: string, quiet: string

const ring = (lon: number, lat: number, d = 1): [number, number][] => [[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]
const poly = (lon: number, lat: number, d = 1) => ({ type: 'Polygon' as const, coordinates: [ring(lon, lat, d)] })
const general = (over: Record<string, unknown> = {}) => ({
  from: '1856-07-17', to: '1859-04-01', lead: true, title: { en: 'A war in the hills' }, body: { en: 'General history, no relative named.' },
  people: [
    { personId: grandpa, at: '1856-11', text: { en: 'Grandpa line' } },
    { personId: living, at: '1857', text: { en: 'Living cousin line' } },
    { personId: hush, text: { en: 'Kept private line' } },
    { personId: stranger, at: '1858-02-03', text: { en: 'Stranger line' } },
  ],
  shape: { kind: 'zones', zones: [
    { id: 'all', name: { en: 'Whole land' }, tone: 3, stages: [{ at: '1856-07-17', outline: poly(-1, 40, 4) }] },
    { id: 'b', name: { en: 'North side' }, tone: 1, stages: [{ at: '1856-07-25', outline: poly(0, 41), label: [0.5, 41.5] }, { at: '1857', outline: poly(0, 41, 2) }] },
  ] },
  ...over,
})
const lines = (a: Actor, key: string) => chronicle.listChronicle(a).entries.find((e) => e.key === key)?.people.map((l) => l.text.en)

beforeAll(() => {
  const make = (givenName: string, extra: Record<string, unknown> = {}) => (people.createPerson(owner, { givenName, surname: 'Inventa', ...extra } as never) as unknown as { id: string }).id
  places.savePlace(owner, null, { name: 'Hill Town Test', lat: 41.2, lon: 1.7 })
  places.savePlace(owner, null, { name: 'Port Test', lat: 41.4, lon: 2.1 })
  places.savePlace(owner, null, { name: 'Quiet Hamlet', lat: 41.6, lon: 0.9 })
  const byName = (n: string) => places.listPlaces(owner).find((p) => p.name === n)!.id
  town = byName('Hill Town Test'); port = byName('Port Test'); quiet = byName('Quiet Hamlet')
  grandpa = make('Grandpa', { deathDate: '1970', birthPlace: 'Hill Town Test', birthPlaceId: town })
  father = make('Father', { deathDate: '1999', birthPlace: 'Port Test', birthPlaceId: port })
  aunt = make('Aunt', { deathDate: '2001' })
  // Only the living cousin was born in the quiet hamlet: to a reader it is a place of a hidden relative.
  living = make('Cousin', { living: true, birthPlace: 'Quiet Hamlet', birthPlaceId: quiet })
  hush = make('Hushed', { deathDate: '1980', keepPrivate: true })
  stranger = make('Stranger', { deathDate: '1990' })
  people.linkPeople(owner, 'son', grandpa, father)
  people.linkPeople(owner, 'daughter', grandpa, aunt)
  people.linkPeople(owner, 'son', father, living)
  people.linkPeople(owner, 'son', father, hush)
})

beforeEach(() => {
  getDb().delete(schema.chronicle).run()
  chronicle.setSwitches(owner, { show: 'all', history: true, chronicle: true })
})
/** The switches as an archive from before Settings > Map has them: never written. */
const unwritten = () => getDb().delete(schema.settings).where(inArray(schema.settings.key, [chronicle.HISTORY_KEY, chronicle.CHRONICLE_KEY])).run()
const stored = (key: string) => getDb().select().from(schema.settings).where(eq(schema.settings.key, key)).get()?.value ?? null

describe('dates', () => {
  it('reads a year, a month and a day, each from its start', () => {
    expect(parseDate('1856')).toBe(1856)
    expect(parseDate('1856-07')).toBeCloseTo(1856 + 182 / 366, 6)
    expect(parseDate('1856-07-17')).toBeCloseTo(1856 + 198 / 366, 6)
    expect(parseDate('1856-01-01')).toBe(1856)
  })
  it('ends a date at the end of its own precision', () => {
    expect(endOfDate('1856')).toBe(1857)
    expect(endOfDate('1856-12')).toBe(1857)
    expect(endOfDate('1859-04-01')).toBeCloseTo(1859 + 91 / 365, 6)
    expect(spanYears('1856')).toEqual({ fromYear: 1856, toYear: 1857 })
    expect(spanYears('1856-07-17', '1859-04-01').toYear).toBeCloseTo(endOfDate('1859-04-01'), 9)
  })
  it('refuses free text, impossible days and years out of range', () => {
    for (const s of ['summer 1856', '1856-7', '36', '1856-13', '1857-02-29', '0999', '2201', '1856/07/17', '']) expect(parseDate(s)).toBeNaN()
    expect(parseDate('1856-02-29')).not.toBeNaN()
  })
  it('prints whole years with a dash and days in the reader\'s language', () => {
    expect(formatSpan('1856', '1859', 'es', 'auto')).toBe('1856–1859')
    expect(formatSpan('1856', undefined, 'es', 'auto')).toBe('1856')
    expect(formatSpan('1856-07-17', '1859-04-01', 'es', 'auto')).toBe('17/07/1856 – 01/04/1859')
    expect(formatSpan('1856-07', '1857', 'en', 'auto')).toBe('Jul 1856 – 1857')
  })
  it('a date the store refuses is a 400 naming the field', () => {
    expect(() => chronicle.putEntry(owner, 'x', general({ from: '1858', to: '1856' }))).toThrow(/to is before from/)
    expect(() => chronicle.putEntry(owner, 'x', general({ from: 'summer of 1856' }))).toThrow(/from/)
    expect(() => chronicle.putEntry(owner, 'x', general({ from: '1856-07' , to: '1856-07' }))).not.toThrow()
  })
})

describe('the order and the words', () => {
  const e = (key: string, fromYear: number, toYear: number, lead = false) => ({ key, fromYear, toYear, lead })
  it('picks what is going on, and which entry speaks for the moment', () => {
    const all = [e('war', 1856.5, 1859.25, true), e('strike', 1857, 1858), e('flood', 1858.1, 1858.3)]
    expect(activeAt(all, 1856.4)).toEqual([])
    expect(activeAt(all, 1857.5).map((x) => x.key)).toEqual(['war', 'strike'])
    expect(activeAt(all, 1858).map((x) => x.key)).toEqual(['war'])
    expect(topEntry(activeAt(all, 1858.2))?.key).toBe('war')
    expect(topEntry(activeAt(all, 1858.2).filter((x) => !x.lead))?.key).toBe('flood')
    expect(topEntry([])).toBeNull()
  })
  it('counts an entry for every whole year it touches, and finds the nearest ones outside a year', () => {
    const all = [e('war', 1856.5, 1859.25, true), e('strike', 1857, 1858), e('flood', 1858.1, 1858.3), e('fair', 1861, 1862)]
    expect(activeIn(all, 1856).map((x) => x.key)).toEqual(['war'])
    expect(activeIn(all, 1858).map((x) => x.key)).toEqual(['war', 'flood'])
    expect(activeIn(all, 1859).map((x) => x.key)).toEqual(['war'])
    expect(activeIn(all, 1860)).toEqual([])
    expect(around(all, 1860)).toEqual({ before: all[0], after: all[3] })
    expect(around(all, 1857)).toEqual({ before: null, after: all[2] })
    expect(around(all, 1855)).toEqual({ before: null, after: all[0] })
    expect(around(all, 1865)).toEqual({ before: all[3], after: null })
  })
  it('reads the reader\'s language, then the archive\'s, then English, then any', () => {
    expect(pickText({ es: 'hola', en: 'hi', ca: 'bon dia' }, 'ca', 'es')).toBe('bon dia')
    expect(pickText({ es: 'hola', en: 'hi' }, 'ca', 'es')).toBe('hola')
    expect(pickText({ en: 'hi', ru: 'привет' }, 'ca', 'es')).toBe('hi')
    expect(pickText({ ru: 'привет' }, 'ca', 'es')).toBe('привет')
    expect(pickText({}, 'ca')).toBe('')
  })
  it('fades an entry in and out over its edges', () => {
    const x = { fromYear: 1856, toYear: 1859 }
    expect(entryFade(x, 1855.99)).toBe(0)
    expect(entryFade(x, 1856.04)).toBeCloseTo(0.5)
    expect(entryFade(x, 1857)).toBe(1)
    expect(entryFade(x, 1858.96)).toBeCloseTo(0.5)
    expect(entryFade(x, 1859)).toBe(0)
  })
  it('makes entries outside the family range reachable and seeks to a visible moment', () => {
    const e = { fromYear: 1700.5, toYear: 1701.25 }
    expect(chronicleRange(1800, 2000, [e, { fromYear: 2010, toYear: 2012 }])).toEqual({ min: 1700, max: 2012 })
    expect(entryFade(e, entryMoment(e))).toBeCloseTo(1)
    const short = { fromYear: 1900, toYear: 1900.02 }
    expect(entryFade(short, entryMoment(short))).toBeCloseTo(1)
  })
  it('identifies the language actually chosen for screen readers', () => {
    expect(textLanguage({ ru: 'Текст', en: 'Text' }, 'fr', 'ru')).toBe('ru')
    expect(textLanguage({ en: 'Text' }, 'ru', 'ca')).toBe('en')
    expect(textLanguage({}, 'ru')).toBeUndefined()
  })
})

describe('a zone through its stages', () => {
  const st = (year: number, hold = false): Stage => ({ at: String(year), year, outline: poly(0, 0), ...(hold ? { hold } : {}) })
  const zone: Pick<Zone, 'stages'> = { stages: [st(1856), st(1857), st(1858, true), st(1859)] }
  it('is not there before its first stage', () => expect(zoneBlend(zone, 1855.9)).toBeNull())
  it('cross-fades between two stages', () => {
    const b = zoneBlend(zone, 1856.25)!
    expect(b.a.year).toBe(1856)
    expect(b.b?.year).toBe(1857)
    expect(b.u).toBeCloseTo(0.25)
    expect(zoneBlend(zone, 1857)!).toMatchObject({ u: 0 })
    expect(zoneBlend(zone, 1857)!.a.year).toBe(1857)
  })
  it('holds a stage marked to hold, until the next one starts', () => {
    expect(zoneBlend(zone, 1858.7)).toEqual({ a: zone.stages[2], u: 0 })
    expect(zoneBlend(zone, 1859)!.a.year).toBe(1859)
  })
  it('stands on its last stage for good', () => expect(zoneBlend(zone, 2000)).toEqual({ a: zone.stages[3], u: 0 }))
  it('frames every point a shape has', () => {
    expect(entryBounds({ kind: 'zones', zones: [{ id: 'a', name: { en: 'a' }, tone: 1, stages: [st(1856)] }] })).toEqual([[0, 0], [1, 1]])
    expect(entryBounds({ kind: 'route', stops: [{ place: 'p', lat: 41, lon: 2 }, { at: [-3, 40] }] } as Shape)).toEqual([[40, -3], [41, 2]])
    expect(entryBounds({ kind: 'places', places: [{ place: 'p' }] })).toBeNull()
    expect(entryBounds({ kind: 'route', stops: [{ at: [179, 0] }, { at: [-179, 1] }] })).toEqual([[0, 179], [1, 181]])
  })
})

describe('writing entries', () => {
  it('does not create history or a live change for an identical replacement', () => {
    const entry = general()
    chronicle.putEntry(owner, 'same', entry)
    const version = chronicle.entryVersion('same')!
    const historyCount = getDb().select().from(schema.history).all().length
    const received: string[] = []
    const client: LiveClient = { id: 'chronicle-test', userId: 'live-test', name: 'Test', focusId: null, canSee: () => true, seesAccounts: true, send: (value) => received.push(value), close: () => {} }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    try {
      join(client)
      chronicle.putEntry(owner, 'same', entry, version)
      vi.advanceTimersByTime(500)
      expect(chronicle.entryVersion('same')).toBe(version)
      expect(getDb().select().from(schema.history).all()).toHaveLength(historyCount)
      expect(received.some((message) => message.startsWith('event: change'))).toBe(false)
      chronicle.putEntry(owner, 'same', general({ body: { en: 'Changed' } }), version)
      vi.advanceTimersByTime(500)
      expect(received.some((message) => message.startsWith('event: change'))).toBe(true)
      expect(() => chronicle.putEntry(owner, 'same', entry, version)).toThrow(/changed since/i)
    } finally {
      leave(client)
      vi.useRealTimers()
    }
  })
  it('one key is one entry: the same body twice leaves one row, and a change replaces it', () => {
    expect(chronicle.putEntry(owner, 'war-in-the-hills', general())).toEqual({ key: 'war-in-the-hills', created: true })
    expect(chronicle.putEntry(owner, 'war-in-the-hills', general())).toEqual({ key: 'war-in-the-hills', created: false })
    expect(getDb().select().from(schema.chronicle).all()).toHaveLength(1)
    const before = chronicle.listChronicle(owner).entries[0].updatedAt
    chronicle.putEntry(owner, 'war-in-the-hills', general({ title: { es: 'Otra' } }))
    const [e] = chronicle.listChronicle(owner).entries
    expect(e.title).toEqual({ es: 'Otra' })
    expect(e.updatedAt).toBeGreaterThan(before)
    expect(e.by).toBe('Owner Person')
  })
  it('deletes by key, and a missing key is a 404', () => {
    chronicle.putEntry(owner, 'gone-soon', general())
    chronicle.deleteEntry(editor, 'gone-soon')
    expect(chronicle.listChronicle(owner).entries).toEqual([])
    expect(() => chronicle.deleteEntry(owner, 'gone-soon')).toThrow('not found')
  })
  it('names every unknown person and place id', () => {
    const bad = general({ people: [{ personId: 'nobody-1', text: { en: 'x' } }, { personId: grandpa, text: { en: 'y' } }, { personId: 'nobody-2', text: { en: 'z' } }], shape: { kind: 'route', stops: [{ place: town }, { place: 'nowhere-9' }] } })
    expect(() => chronicle.putEntry(owner, 'bad', bad)).toThrow('unknown people: nobody-1, nobody-2; unknown places: nowhere-9')
  })
  it('a mention needs namesPeople, and its person among the lines', () => {
    const named = (namesPeople: boolean, id: string) => general({ namesPeople, body: { en: `Then [@Grandpa](person:${id}) left.` } })
    expect(() => chronicle.putEntry(owner, 'm', named(false, grandpa))).toThrow(/namesPeople/)
    expect(() => chronicle.putEntry(owner, 'm', named(true, father))).toThrow(`mentioned but not in people: ${father}`)
    expect(() => chronicle.putEntry(owner, 'm', named(true, grandpa))).not.toThrow()
    // A relative's own sentence cannot smuggle another relative in.
    expect(() => chronicle.putEntry(owner, 'm2', general({ people: [{ personId: grandpa, text: { en: `with [@F](person:${father})` } }] }))).toThrow(/namesPeople/)
  })
  it('checks keys, words, links, coordinates and stages', () => {
    expect(() => chronicle.putEntry(owner, 'Bad Key', general())).toThrow(/key/)
    expect(() => chronicle.putEntry(owner, 'a'.repeat(81), general())).toThrow(/key/)
    expect(() => chronicle.putEntry(owner, 'k', general({ title: {} }))).toThrow(/title/)
    expect(() => chronicle.putEntry(owner, 'k', general({ title: { en: 'x'.repeat(81) } }))).toThrow(/title/)
    expect(() => chronicle.putEntry(owner, 'k', general({ title: { ja: '戦争' } }))).toThrow(/title/)
    expect(() => chronicle.putEntry(owner, 'k', general({ link: { en: 'http://plain.example' } }))).toThrow(/link/)
    expect(() => chronicle.putEntry(owner, 'k', general({ link: { en: 'javascript:alert(1)' } }))).toThrow(/link/)
    expect(() => chronicle.putEntry(owner, 'k', general({ shap: { kind: 'places', places: [{ place: town }] } }))).toThrow()
    expect(() => chronicle.putEntry(owner, 'k', general({ people: [{ personId: grandpa, text: { en: 'x'.repeat(401) } }] }))).toThrow(/people/)
    const zones = (stages: unknown[]) => general({ shape: { kind: 'zones', zones: [{ id: 'a', name: { en: 'a' }, tone: 1, stages }] } })
    expect(() => chronicle.putEntry(owner, 'k', zones([{ at: '1857', outline: poly(0, 0) }, { at: '1856', outline: poly(0, 0) }]))).toThrow(/rising/)
    expect(() => chronicle.putEntry(owner, 'k', zones([{ at: '1857', outline: { type: 'Polygon', coordinates: [[[0, 0], [200, 0], [1, 1], [0, 0]]] } }]))).toThrow(/shape/)
    expect(() => chronicle.putEntry(owner, 'k', zones([{ at: '1857', outline: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } }]))).toThrow(/shape/)
    const big = Array.from({ length: 5001 }, (_, i) => [i / 10000, 0])
    big.push(big[0])
    expect(() => chronicle.putEntry(owner, 'k', zones([{ at: '1857', outline: { type: 'Polygon', coordinates: [big] } }]))).toThrow(/5000/)
    expect(() => chronicle.putEntry(owner, 'k', general({ shape: { kind: 'route', stops: [{ place: town }] } }))).toThrow(/shape/)
    expect(() => chronicle.putEntry(owner, 'k', general({ shape: { kind: 'route', stops: [{ place: town }, { place: port }], unsure: [1] } }))).toThrow(/unsure/)
    expect(() => chronicle.putEntry(owner, 'k', zones([{ at: '0999', outline: poly(0, 0) }]))).toThrow(/at/)
  })
  it('rejects a shape whose total size is too large even when each stage is within its point limit', () => {
    const ring = Array.from({ length: 4000 }, (_, i): [number, number] => [i / 1000, 40 + i / 1000])
    ring.push(ring[0])
    const stages = Array.from({ length: 30 }, (_, i) => ({ at: String(1900 + i), outline: { type: 'Polygon', coordinates: [ring] } }))
    const zones = Array.from({ length: 4 }, (_, i) => ({ id: String(i), name: { en: 'Zone' }, tone: 1, stages }))
    expect(() => chronicle.putEntry(owner, 'too-large', general({ from: '1900', to: '1930', shape: { kind: 'zones', zones } }))).toThrow(/shape.*large/i)
    expect(chronicle.listChronicle(owner).entries).toEqual([])
  })
  it('limits new text while preserving an existing oversized entry', () => {
    const large = general({ people: Array.from({ length: 200 }, () => ({ personId: grandpa, text: { en: 'x'.repeat(400) } })) })
    expect(() => chronicle.putEntry(owner, 'large-text', large)).toThrow(/text.*large/i)
    const multilingual = Object.fromEntries(LANGS.map((lang) => [lang, 'я'.repeat(4000)]))
    expect(() => chronicle.putEntry(owner, 'large-utf8', general({ body: multilingual, people: [] }))).toThrow(/text.*large/i)
    chronicle.putEntry(owner, 'legacy-text', general({ people: [] }))
    const stored = large.people.map((line) => ({ ...line }))
    getDb().update(schema.chronicle).set({ people: JSON.stringify(stored) }).where(eq(schema.chronicle.key, 'legacy-text')).run()
    const existing = chronicle.entryForEditing(owner, 'legacy-text')
    expect(() => chronicle.editEntry(owner, 'legacy-text', { seen: existing.updatedAt, title: { en: 'Revised' } })).not.toThrow()
    expect(chronicle.entryForEditing(owner, 'legacy-text').entry.people).toHaveLength(200)
    const revised = chronicle.entryForEditing(owner, 'legacy-text')
    expect(() => chronicle.editEntry(owner, 'legacy-text', { seen: revised.updatedAt, body: { en: 'x'.repeat(4000) } })).toThrow(/text.*large/i)
  })
  it('a corrupt entry does not prevent other entries being read or return an unsafe link', () => {
    chronicle.putEntry(owner, 'bad', general())
    chronicle.putEntry(owner, 'good', general({ link: { en: 'https://example.com' } }))
    getDb().update(schema.chronicle).set({ people: '{broken' }).where(eq(schema.chronicle.key, 'bad')).run()
    getDb().update(schema.chronicle).set({ link: JSON.stringify({ en: 'javascript:alert(1)' }) }).where(eq(schema.chronicle.key, 'good')).run()
    const entries = chronicle.listChronicle(owner).entries
    expect(entries.map((e) => e.key)).toEqual(['good'])
    expect(entries[0].link).toEqual({})
  })
  it('rounds coordinates to three decimals and works out each stage\'s year', () => {
    chronicle.putEntry(owner, 'fine', general({ shape: { kind: 'zones', zones: [{ id: 'a', name: { en: 'a' }, tone: 2, stages: [{ at: '1857-07', outline: { type: 'Polygon', coordinates: [[[0.12345, 40.98765], [1, 40], [1, 41], [0.12345, 40.98765]]] } }] }] } }))
    const { shape } = chronicle.shapeFor(owner, 'fine')
    if (shape.kind !== 'zones') throw new Error('zones expected')
    expect(shape.zones[0].stages[0].outline.coordinates[0][0]).toEqual([0.123, 40.988])
    expect(shape.zones[0].stages[0].year).toBeCloseTo(parseDate('1857-07'))
    chronicle.putEntry(owner, 'after-shape', general({ shape: null }))
    expect(chronicle.listChronicle(owner).entries.map((entry) => entry.key)).toContain('after-shape')
  })
  it('keeps chronicle text in every language offered by the app', () => {
    const title = Object.fromEntries(LANGS.map((lang) => [lang, `Title ${lang}`]))
    chronicle.putEntry(owner, 'languages', general({ title, body: { uk: 'Історія родини' } }))
    const entry = chronicle.listChronicle(owner).entries.find((e) => e.key === 'languages')!
    for (const lang of LANGS) expect(pickText(entry.title, lang)).toBe(`Title ${lang}`)
    expect(pickText(entry.body, 'uk')).toBe('Історія родини')
    expect(textLanguage(entry.body, 'uk')).toBe('uk')
  })
  it('only an editor or the owner writes; a reader, a reader token and a link cannot', () => {
    const g = guestOf(createShare(owner, { name: 'w' }).token)
    for (const a of [readerCookie, token('reader'), g]) {
      expect(() => chronicle.putEntry(a, 'no', general())).toThrow('forbidden')
      expect(() => chronicle.deleteEntry(a, 'no')).toThrow('forbidden')
      expect(() => chronicle.setSwitches(a, { show: 'all' })).toThrow('forbidden')
    }
    expect(() => chronicle.setSwitches(editor, { show: 'all' })).toThrow('forbidden')
    expect(() => chronicle.setSwitches(token('editor'), { show: 'all' })).toThrow('forbidden')
  })
  it('a review token queues an entry; acceptance writes history and undo removes it', async () => {
    const bot = token('editor', true)
    const result = await dispatch(bot, 'chronicle_put', { key: 'by-agent', entry: general() })
    expect(result.status).toBe('pending_review')
    expect(chronicle.listChronicle(owner).entries).toEqual([])
    const accepted = acceptProposal(owner, result.proposalId)
    expect(chronicle.listChronicle(owner).entries.map((e) => e.key)).toContain('by-agent')
    expect(accepted.historyId).toBeTruthy()
    undo(owner, accepted.historyId!, 'Undo chronicle')
    expect(chronicle.listChronicle(owner).entries).toEqual([])
  })
  it('does not present a token name as a person who wrote an entry', () => {
    const bot = { ...editor, tokenId: 'token', name: 'A relative' }
    chronicle.putEntry(bot, 'agent-identity', general())
    expect(chronicle.listChronicle(owner).entries[0].by).toBe('')
  })
  it('does not overwrite a chronicle entry changed after a draft was queued', async () => {
    chronicle.putEntry(owner, 'contested', general())
    const seen = chronicle.entryVersion('contested')
    await expect(dispatch(token('editor', true), 'chronicle_put', { key: 'contested', entry: general() })).rejects.toThrow(/version/)
    const result = await dispatch(token('editor', true), 'chronicle_put', { key: 'contested', seen, entry: general({ title: { en: 'Draft' } }) })
    chronicle.putEntry(owner, 'contested', general({ title: { en: 'Newer' } }))
    expect(() => acceptProposal(owner, result.proposalId)).toThrow(/changed/)
    expect(chronicle.listChronicle(owner).entries[0].title).toEqual({ en: 'Newer' })
  })
  it('a review token queues deletion and undo restores the entry', async () => {
    chronicle.putEntry(owner, 'remove-me', general())
    const result = await dispatch(token('editor', true), 'chronicle_delete', { key: 'remove-me', seen: chronicle.entryVersion('remove-me') })
    expect(chronicle.listChronicle(owner).entries.map((e) => e.key)).toContain('remove-me')
    const accepted = acceptProposal(owner, result.proposalId)
    expect(chronicle.listChronicle(owner).entries).toEqual([])
    undo(owner, accepted.historyId!, 'Undo deletion')
    expect(chronicle.listChronicle(owner).entries.map((e) => e.key)).toContain('remove-me')
  })
  it('owner edits preserve the rest of the entry and refuse stale changes', () => {
    chronicle.putEntry(owner, 'edit-owner', general({ title: { en: 'Original', ru: 'Оригинал' } }))
    const initial = chronicle.entryForEditing(owner, 'edit-owner')
    expect(() => chronicle.entryForEditing(readerCookie, 'edit-owner')).toThrow('forbidden')
    chronicle.editEntry(owner, 'edit-owner', { seen: initial.updatedAt, title: { en: 'Changed' } })
    expect(chronicle.listChronicle(owner).entries[0].title).toEqual({ en: 'Changed', ru: 'Оригинал' })
    expect(chronicle.shapeFor(owner, 'edit-owner').shape.kind).toBe('zones')
    expect(() => chronicle.editEntry(owner, 'edit-owner', { seen: initial.updatedAt, title: { en: 'Stale' } })).toThrow(/changed/)
  })
  it('the routes: reads open to links, writes not, the switch for people only', () => {
    const r = (m: string, p: string) => chronicleRoutes.find((x) => x.method === m && x.path === p)!
    const guest = { role: 'reader' as const, guest: true }
    expect(may(guest, r('GET', 'chronicle').access)).toBe(true)
    expect(may(guest, r('GET', 'chronicle/:key/shape').access)).toBe(true)
    expect(may(guest, r('PUT', 'chronicle/:key').access)).toBe(false)
    expect(may(guest, r('DELETE', 'chronicle/:key').access)).toBe(false)
    expect(forPrograms(r('PUT', 'chronicle'))).toBe(false)
    expect(may(guest, r('GET', 'chronicle/switches').access)).toBe(true)
    expect(r('PUT', 'chronicle/:key').op).toBe('chronicle_put')
    expect(r('DELETE', 'chronicle/:key').op).toBe('chronicle_delete')
    const spec = openApi(chronicleRoutes)
    const put = spec.paths['/api/v1/chronicle/{key}'].put as { requestBody: { content: { 'application/json': { schema: { properties: Record<string, unknown> } } } } }
    const body = put.requestBody.content['application/json'].schema
    expect(body.properties).toHaveProperty('from')
    expect(body.properties).not.toHaveProperty('entry')
    const get = spec.paths['/api/v1/chronicle'].get as { parameters: { name: string; in: string }[]; responses: Record<string, unknown> }
    expect(get.parameters).toContainEqual(expect.objectContaining({ name: 'If-None-Match', in: 'header' }))
    expect(get.responses).toHaveProperty('304')
  })
})

describe('who gets what', () => {
  it('serves only the displayed language without changing fallback, editor data, privacy or validators', async () => {
    chronicle.putEntry(owner, 'translated', general({
      title: { en: 'English title', ru: 'Русское название' },
      body: { es: 'Texto español', en: 'English text' },
      link: { en: 'https://example.org/en', ru: 'https://example.org/ru' },
      people: [{ personId: grandpa, text: { ru: 'Русская строка', en: 'English line' } }],
    }))
    chronicle.putEntry(owner, 'private-projection', general({ namesPeople: true, people: [{ personId: living, text: { ru: 'Секрет' } }], title: { ru: 'Частное' } }))
    const route = chronicleRoutes.find((r) => r.method === 'GET' && r.path === 'chronicle')!
    const request = (actor: Actor, query = '', tag?: string) => route.handler({ actor, params: {}, req: new Request(`http://localhost/api/v1/chronicle${query}`, { headers: tag ? { 'If-None-Match': tag } : {} }), query: new URLSearchParams(query), body: async () => null }) as Promise<Response>
    const full = await (await request(owner)).json()
    const projected = await request(owner, '?display=1&lang=ru&archiveLang=es')
    const projectedTag = projected.headers.get('etag')!
    const result = await projected.json()
    const original = full.entries.find((e: { key: string }) => e.key === 'translated')
    const compact = result.entries.find((e: { key: string }) => e.key === 'translated')
    expect(compact.title).toEqual({ ru: 'Русское название' })
    expect(compact.body).toEqual({ es: 'Texto español' })
    expect(compact.people[0].text).toEqual({ ru: 'Русская строка' })
    expect(compact.link).toEqual({ ru: 'https://example.org/ru' })
    expect(pickText(compact.body, 'ru', 'es')).toBe(pickText(original.body, 'ru', 'es'))
    expect(original.title).toEqual({ en: 'English title', ru: 'Русское название' })
    expect(chronicle.entryForEditing(owner, 'translated').entry.title).toEqual(original.title)
    expect((await request(owner, '?display=1&lang=ru&archiveLang=es', projectedTag)).status).toBe(304)
    const english = await request(owner, '?display=1&lang=en&archiveLang=es', projectedTag)
    expect(english.status).toBe(200)
    expect((await english.json()).entries.find((e: { key: string }) => e.key === 'translated').title).toEqual({ en: 'English title' })
    expect((await request(owner, '', projectedTag)).status).toBe(200)
    for (const [lang, archiveLang] of [['de', 'es'], ['de', 'fr'], ['es', 'ru']]) {
      const data = await (await request(owner, `?display=1&lang=${lang}&archiveLang=${archiveLang}`)).json()
      const item = data.entries.find((e: { key: string }) => e.key === 'translated')
      for (const field of ['title', 'body', 'link']) expect(pickText(item[field], lang, archiveLang)).toBe(pickText(original[field], lang, archiveLang))
      expect(pickText(item.people[0].text, lang, archiveLang)).toBe(pickText(original.people[0].text, lang, archiveLang))
    }
    const reader = await request(readerCookie, '?display=1&lang=ru&archiveLang=es', projectedTag)
    expect(reader.status).toBe(200)
    expect((await reader.json()).entries.some((e: { key: string }) => e.key === 'private-projection')).toBe(false)
  })
  it('revalidates a chronicle response without sharing private content across roles', async () => {
    chronicle.putEntry(owner, 'private', general({ namesPeople: true, people: [{ personId: living, text: { en: 'Private line' } }], title: { en: 'Private title' } }))
    const route = chronicleRoutes.find((r) => r.method === 'GET' && r.path === 'chronicle')!
    const request = (actor: Actor, tag?: string) => route.handler({ actor, params: {}, req: new Request('http://localhost/api/v1/chronicle', { headers: tag ? { 'If-None-Match': tag } : {} }), query: new URLSearchParams(), body: async () => null }) as Promise<Response>
    const first = await request(owner)
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('private, no-cache')
    const tag = first.headers.get('etag')!
    expect(tag).toMatch(/^W\//)
    expect((await request(owner, tag)).status).toBe(304)
    expect((await request(owner, `"other", ${tag.slice(2)}`)).status).toBe(304)
    const readerResponse = await request(readerCookie, tag)
    expect(readerResponse.status).toBe(200)
    expect(await readerResponse.text()).not.toContain('Private title')
    chronicle.putEntry(owner, 'private', general({ title: { en: 'Changed title' } }))
    expect((await request(owner, tag)).status).toBe(200)
  })
  it('keeps cached validators separate for different branches of the same guest', async () => {
    for (const [key, id] of [['grandpa', grandpa], ['father', father]]) chronicle.putEntry(owner, key, general({ namesPeople: true, people: [{ personId: id, text: { en: key } }], title: { en: key } }))
    const route = chronicleRoutes.find((r) => r.method === 'GET' && r.path === 'chronicle')!
    const guest = (id: string): Actor => ({ userId: 'same-guest', name: 'Guest', role: 'reader', personId: null, guest: { viewId: 'same-view', only: new Set([id]) } })
    const request = (actor: Actor, tag?: string) => route.handler({ actor, params: {}, req: new Request('http://localhost/api/v1/chronicle', { headers: tag ? { 'If-None-Match': tag } : {} }), query: new URLSearchParams(), body: async () => null }) as Promise<Response>
    const first = await request(guest(grandpa))
    const tag = first.headers.get('etag')!
    expect(await first.text()).toContain('grandpa')
    expect((await request(guest(grandpa), tag)).status).toBe(304)
    const other = await request(guest(father), tag)
    expect(other.status).toBe(200)
    const body = await other.text()
    expect(body).toContain('father')
    expect(body).not.toContain('grandpa')
  })
  it('invalidates a reader validator after a privacy change from another database connection', async () => {
    const id = (people.createPerson(owner, { givenName: 'Visible', deathDate: '1900' }) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'changed-privacy', general({ namesPeople: true, people: [{ personId: id, text: { en: 'Line' } }], title: { en: 'Private after change' } }))
    const route = chronicleRoutes.find((r) => r.method === 'GET' && r.path === 'chronicle')!
    const request = (tag?: string) => route.handler({ actor: readerCookie, params: {}, req: new Request('http://localhost/api/v1/chronicle', { headers: tag ? { 'If-None-Match': tag } : {} }), query: new URLSearchParams(), body: async () => null }) as Promise<Response>
    const first = await request()
    const tag = first.headers.get('etag')!
    expect(await first.text()).toContain('Private after change')
    expect((await request(tag)).status).toBe(304)
    const other = new Database(getDb().$client.name)
    try { other.prepare('update persons set keep_private = 1 where id = ?').run(id) } finally { other.close() }
    const changed = await request(tag)
    expect(changed.status).toBe(200)
    expect(await changed.text()).not.toContain('Private after change')
  })
  it('updates default mention names on rename, preserves custom wording, and undoes both together', async () => {
    const id = (people.createPerson(owner, { givenName: 'Ada', surname: 'Old', deathDate: '1900' }) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'renamed-person', general({ namesPeople: true, people: [{ personId: id, text: { en: `[@Ada Old](person:${id})` } }], body: { en: `[@Ada Old](person:${id}) met [@Ada](person:${id}).` } }))
    chronicle.putEntry(owner, 'unrelated-damaged', general({ people: [] }))
    getDb().update(schema.chronicle).set({ people: '{broken' }).where(eq(schema.chronicle.key, 'unrelated-damaged')).run()
    const before = chronicle.entryForEditing(owner, 'renamed-person')
    const { historyId } = await withHistoryScope(() => people.updatePerson(owner, id, { surname: 'New' }))
    let entry = chronicle.listChronicle(owner).entries.find((e) => e.key === 'renamed-person')!
    expect(entry.body.en).toBe(`[@Ada New](person:${id}) met [@Ada](person:${id}).`)
    expect(entry.people[0].text.en).toBe(`[@Ada New](person:${id})`)
    expect(() => chronicle.editEntry(owner, 'renamed-person', { seen: before.updatedAt, title: { en: 'Stale' } })).toThrow(/changed/)
    expect(historyId).toBeTruthy()
    undo(owner, historyId!, 'Undo rename')
    entry = chronicle.listChronicle(owner).entries.find((e) => e.key === 'renamed-person')!
    expect(entry.body.en).toBe(`[@Ada Old](person:${id}) met [@Ada](person:${id}).`)
    expect(people.getPersonRow(id).surname).toBe('Old')
  })
  it('keeps a quoted name valid in stored mention text after a rename', () => {
    const id = (people.createPerson(owner, { givenName: 'Ada "A"', surname: 'Old', deathDate: '1900' }) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'quoted-person', general({ namesPeople: true, people: [{ personId: id, text: { en: 'Line' } }], body: { en: `[@Ada "A" Old](person:${id})` } }))
    const row = getDb().select().from(schema.chronicle).where(eq(schema.chronicle.key, 'quoted-person')).get()!
    getDb().update(schema.chronicle).set({ body: row.body.replace('person:', '\\u0070erson:') }).where(eq(schema.chronicle.key, 'quoted-person')).run()
    people.updatePerson(owner, id, { surname: 'New' })
    expect(chronicle.listChronicle(owner).entries[0].body.en).toBe(`[@Ada "A" New](person:${id})`)
  })
  it('undoes coalesced renames together with their mention text', async () => {
    const id = (people.createPerson(owner, { givenName: 'Ada', surname: 'Old', deathDate: '1900' }) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'renamed-twice', general({ namesPeople: true, people: [{ personId: id, text: { en: 'Line' } }], body: { en: `[@Ada Old](person:${id})` } }))
    const first = await withHistoryScope(() => people.updatePerson(owner, id, { surname: 'Middle' }))
    const second = await withHistoryScope(() => people.updatePerson(owner, id, { surname: 'New' }))
    expect(second.historyId).toBe(first.historyId)
    expect(chronicle.listChronicle(owner).entries[0].body.en).toBe(`[@Ada New](person:${id})`)
    undo(owner, second.historyId!, 'Undo renames')
    expect(people.getPersonRow(id).surname).toBe('Old')
    expect(chronicle.listChronicle(owner).entries[0].body.en).toBe(`[@Ada Old](person:${id})`)
  })
  it('refuses to undo a rename over a newer chronicle edit', async () => {
    const id = (people.createPerson(owner, { givenName: 'Ada', surname: 'Old', deathDate: '1900' }) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'rename-conflict', general({ namesPeople: true, people: [{ personId: id, text: { en: 'Line' } }], body: { en: `[@Ada Old](person:${id})` } }))
    const { historyId } = await withHistoryScope(() => people.updatePerson(owner, id, { surname: 'New' }))
    const current = chronicle.entryForEditing(owner, 'rename-conflict')
    chronicle.editEntry(owner, 'rename-conflict', { seen: current.updatedAt, body: { en: `[@Ada New](person:${id}) added later` } })
    expect(() => undo(owner, historyId!, 'Undo rename')).toThrow(/changed later/i)
    expect(people.getPersonRow(id).surname).toBe('New')
    expect(chronicle.listChronicle(owner).entries[0].body.en).toContain('added later')
  })
  it('does not expose a corrupt entry with an unprotected person mention', () => {
    chronicle.putEntry(owner, 'unprotected', general())
    chronicle.putEntry(owner, 'unlisted', general({ namesPeople: true, people: [] }))
    const body = JSON.stringify({ en: `[@Private](person:${living})` })
    getDb().update(schema.chronicle).set({ body }).where(inArray(schema.chronicle.key, ['unprotected', 'unlisted'])).run()
    expect(chronicle.listChronicle(owner).entries.map((e) => e.key)).toEqual(expect.arrayContaining(['unprotected', 'unlisted']))
    expect(chronicle.listChronicle(readerCookie).entries).toEqual([])
    expect(() => chronicle.shapeFor(readerCookie, 'unprotected')).toThrow('not found')
  })
  it('keeps a named entry visible to the owner after deletion without exposing it to readers; undo restores it', () => {
    const id = (people.createPerson(owner, { givenName: 'Temporary', deathDate: '1900' }) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'named-deleted', general({ namesPeople: true, people: [{ personId: id, text: { en: 'Private line' } }], body: { en: `[@Temporary](person:${id})` } }))
    people.deletePerson(owner, id)
    expect(chronicle.listChronicle(owner).entries.map((e) => e.key)).toContain('named-deleted')
    expect(chronicle.listChronicle(readerCookie).entries.map((e) => e.key)).not.toContain('named-deleted')
    const edit = chronicle.entryForEditing(owner, 'named-deleted')
    chronicle.editEntry(owner, 'named-deleted', { seen: edit.updatedAt, title: { en: 'Revised' } })
    expect(chronicle.listChronicle(readerCookie).entries.map((e) => e.key)).not.toContain('named-deleted')
    const deletion = getDb().select().from(schema.history).all().findLast((h) => h.summary.includes('Temporary'))!
    undo(owner, deletion.id, 'Undo person deletion')
    expect(chronicle.listChronicle(readerCookie).entries.map((e) => e.key)).toContain('named-deleted')
  })
  it('moves chronicle references on person merge and restores them on undo', () => {
    const make = (name: string) => (people.createPerson(owner, { givenName: name, deathDate: '1900' }) as unknown as { id: string }).id
    const keep = make('Keep'), drop = make('Duplicate')
    chronicle.putEntry(owner, 'merged-person', general({ namesPeople: true, people: [{ personId: drop, text: { en: 'Line' } }], body: { en: `[@Duplicate](person:${drop})` } }))
    const row = getDb().select().from(schema.chronicle).where(eq(schema.chronicle.key, 'merged-person')).get()!
    getDb().update(schema.chronicle).set({ body: row.body.replace('person:', '\\u0070erson:') }).where(eq(schema.chronicle.key, 'merged-person')).run()
    const result = mergePeople(owner, { keepId: keep, dropId: drop, seen: { keep: people.getPersonRow(keep).updatedAt, drop: people.getPersonRow(drop).updatedAt } })
    let entry = chronicle.listChronicle(owner).entries[0]
    expect(entry.people[0].personId).toBe(keep)
    expect(entry.body.en).toBe(`[@Keep](person:${keep})`)
    undo(owner, result.historyId!, 'Undo merge')
    entry = chronicle.listChronicle(owner).entries[0]
    expect(entry.people[0].personId).toBe(drop)
    expect(entry.body.en).toBe(`[@Duplicate](person:${drop})`)
  })
  it('updates both default names when a merge keeps the dropped card name', () => {
    const make = (name: string) => (people.createPerson(owner, { givenName: name, deathDate: '1900' }) as unknown as { id: string }).id
    const keep = make('Keep'), drop = make('Duplicate')
    chronicle.putEntry(owner, 'merged-names', general({ namesPeople: true, people: [{ personId: keep, text: { en: 'First' } }, { personId: drop, text: { en: 'Second' } }], body: { en: `[@Keep](person:${keep}) and [@Duplicate](person:${drop}) ([@D.](person:${drop}))` } }))
    const result = mergePeople(owner, { keepId: keep, dropId: drop, choose: { givenName: 'drop' }, seen: { keep: people.getPersonRow(keep).updatedAt, drop: people.getPersonRow(drop).updatedAt } })
    expect(chronicle.listChronicle(owner).entries[0].body.en).toBe(`[@Duplicate](person:${keep}) and [@Duplicate](person:${keep}) ([@D.](person:${keep}))`)
    undo(owner, result.historyId!, 'Undo merge')
    expect(chronicle.listChronicle(owner).entries[0].body.en).toBe(`[@Keep](person:${keep}) and [@Duplicate](person:${drop}) ([@D.](person:${drop}))`)
  })
  it('allows a person merge when an unrelated chronicle entry is corrupt', () => {
    const make = (name: string) => (people.createPerson(owner, { givenName: name, deathDate: '1900' }) as unknown as { id: string }).id
    const keep = make('Keep'), drop = make('Duplicate')
    chronicle.putEntry(owner, 'corrupt', general({ people: [] }))
    getDb().update(schema.chronicle).set({ people: '{broken' }).where(eq(schema.chronicle.key, 'corrupt')).run()
    const result = mergePeople(owner, { keepId: keep, dropId: drop, seen: { keep: people.getPersonRow(keep).updatedAt, drop: people.getPersonRow(drop).updatedAt } })
    expect(() => people.getPersonRow(drop)).toThrow()
    expect(getDb().select().from(schema.chronicle).where(eq(schema.chronicle.key, 'corrupt')).get()?.people).toBe('{broken')
    undo(owner, result.historyId!, 'Undo merge')
    expect(people.getPersonRow(drop).id).toBe(drop)
  })
  it('refuses a merge when a corrupt chronicle entry may refer to the dropped person', () => {
    const make = (name: string) => (people.createPerson(owner, { givenName: name, deathDate: '1900' }) as unknown as { id: string }).id
    const keep = make('Keep'), drop = make('Duplicate')
    chronicle.putEntry(owner, 'corrupt-reference', general({ people: [] }))
    const encodedId = `\\u${drop.charCodeAt(0).toString(16).padStart(4, '0')}${drop.slice(1)}`
    getDb().update(schema.chronicle).set({ people: `{broken ${encodedId}` }).where(eq(schema.chronicle.key, 'corrupt-reference')).run()
    expect(() => mergePeople(owner, { keepId: keep, dropId: drop, seen: { keep: people.getPersonRow(keep).updatedAt, drop: people.getPersonRow(drop).updatedAt } })).toThrow(/damaged chronicle/i)
    expect(people.getPersonRow(drop).id).toBe(drop)
  })
  /** Every way in that sees only the public: none may receive a line of someone hidden from them. */
  const readers = () => {
    const { id: branch } = views.createView(owner, { name: `Father's branch ${Math.random()}`, scope: 'descendants', focusId: father, collapsed: [] })
    return {
      'reader token': token('reader'),
      'reader cookie': readerCookie,
      'plain link': guestOf(createShare(owner, { name: 'plain' }).token),
      'link with a view': guestOf(createShare(owner, { name: 'view', viewId: branch }).token),
    } as Record<string, Actor>
  }
  const hiddenFrom = (who: string) => ({
    // The living cousin is hidden from every reader; the one kept private always is; a view drops
    // everyone outside it (grandpa and the stranger are above or beside father's branch).
    'reader token': ['Living cousin line', 'Kept private line'],
    'reader cookie': ['Living cousin line', 'Kept private line'],
    'plain link': ['Living cousin line', 'Kept private line'],
    'link with a view': ['Living cousin line', 'Kept private line', 'Grandpa line', 'Stranger line'],
  } as Record<string, string[]>)[who]
  const ALL = ['Grandpa line', 'Living cousin line', 'Kept private line', 'Stranger line']

  it('the owner, an editor and an editor token get every line', () => {
    chronicle.putEntry(owner, 'war', general())
    for (const a of [owner, editor, token('editor')]) expect(lines(a, 'war')?.sort()).toEqual([...ALL].sort())
  })

  it('every reader gets only the lines of relatives shown to them, and nothing else of the hidden', () => {
    chronicle.putEntry(owner, 'war', general())
    for (const [who, a] of Object.entries(readers())) {
      const hidden = hiddenFrom(who)
      const got = chronicle.listChronicle(a)
      if (who === 'link with a view') {
        expect(got.entries).toEqual([])
        continue
      }
      expect(lines(a, 'war')?.sort(), who).toEqual(ALL.filter((l) => !hidden.includes(l)).sort())
      // Not the words, not the id, anywhere in the answer.
      const wire = JSON.stringify(got)
      for (const l of hidden) expect(wire, who).not.toContain(l)
      if (hidden.includes('Living cousin line')) expect(wire, who).not.toContain(living)
      expect(wire, who).not.toContain(hush)
      // A reader is not told which account wrote it.
      expect(got.entries[0].by, who).toBe('')
      expect(got.show, who).toBeUndefined()
      // The general entry stays, with its text untouched.
      expect(got.entries[0].body, who).toEqual({ en: 'General history, no relative named.' })
    }
  })

  it('an entry whose words name relatives vanishes whole for anyone who cannot see them all', () => {
    chronicle.putEntry(owner, 'journey', general({ namesPeople: true, body: { en: `[@G](person:${grandpa}) walked with [@C](person:${living}).` }, people: [{ personId: grandpa, text: { en: 'Grandpa line' } }, { personId: living, text: { en: 'Living cousin line' } }] }))
    chronicle.putEntry(owner, 'only-dead', general({ namesPeople: true, body: { en: `[@G](person:${grandpa}) stayed.` }, people: [{ personId: grandpa, text: { en: 'Grandpa line' } }] }))
    const rs = readers()
    for (const [who, a] of Object.entries(rs)) {
      const keys = chronicle.listChronicle(a).entries.map((e) => e.key)
      const seesBoth = !hiddenFrom(who).includes('Living cousin line') && !hiddenFrom(who).includes('Grandpa line')
      expect(keys.includes('journey'), who).toBe(seesBoth)
      expect(keys.includes('only-dead'), who).toBe(!hiddenFrom(who).includes('Grandpa line'))
      if (!seesBoth) {
        expect(JSON.stringify(chronicle.listChronicle(a)), who).not.toContain('walked with')
        expect(() => chronicle.shapeFor(a, 'journey'), who).toThrow('not found')
      }
    }
    // Nobody in this set sees both.
    expect(Object.entries(rs).filter(([, a]) => chronicle.listChronicle(a).entries.some((e) => e.key === 'journey')).map(([w]) => w)).toEqual([])
    expect(chronicle.listChronicle(owner).entries.map((e) => e.key).sort()).toEqual(['journey', 'only-dead'])
  })

  it('a branch-restricted link does not receive the words of an entry naming someone outside its branch', () => {
    const { id: branch } = views.createView(owner, { name: 'Restricted chronicle branch', scope: 'descendants', focusId: father, collapsed: [] })
    const link = guestOf(createShare(owner, { name: 'restricted', viewId: branch }).token)
    chronicle.putEntry(owner, 'outside-branch', general({ namesPeople: false, body: { en: 'Outside branch words' }, people: [{ personId: aunt, text: { en: 'Outside line' } }] }))
    expect(JSON.stringify(chronicle.listChronicle(link))).not.toContain('Outside branch words')
    expect(() => chronicle.shapeFor(link, 'outside-branch')).toThrow('not found')
  })

  it('a deleted person’s line remains for the owner but is hidden from readers', () => {
    const gone = (people.createPerson(owner, { givenName: 'Brief', surname: 'Inventa', deathDate: '1950' } as never) as unknown as { id: string }).id
    chronicle.putEntry(owner, 'w', general({ people: [{ personId: gone, text: { en: 'Brief line' } }, { personId: grandpa, text: { en: 'Grandpa line' } }] }))
    people.deletePerson(owner, gone)
    expect(lines(owner, 'w')).toEqual(['Brief line', 'Grandpa line'])
    expect(lines(readerCookie, 'w')).toEqual(['Grandpa line'])
  })

  it('until it is shown to all, readers get nothing, and no shape; whoever may write it sees it', () => {
    chronicle.putEntry(owner, 'war', general())
    chronicle.setSwitches(owner, { show: 'owner' })
    for (const [who, a] of Object.entries(readers())) {
      expect(chronicle.listChronicle(a), who).toEqual({ entries: [] })
      expect(() => chronicle.shapeFor(a, 'war'), who).toThrow('not found')
    }
    expect(chronicle.listChronicle(owner)).toMatchObject({ show: 'owner', entries: [{ key: 'war' }] })
    // An editor writes an entry and sees it, in person, through the assistant or with a token.
    chronicle.putEntry(editor, 'war', general({ title: { en: 'By an editor' } }))
    for (const a of [editor, { ...editor, assistant: true }, token('editor')]) {
      expect(lines(a, 'war')?.length).toBe(4)
      expect(chronicle.shapeFor(a, 'war').shape.kind).toBe('zones')
      expect(chronicle.listChronicle(a)).not.toHaveProperty('show')
    }
    // Missing or anything else than "all" is the owner alone.
    getDb().delete(schema.settings).where(eq(schema.settings.key, chronicle.SHOW_KEY)).run()
    expect(chronicle.listChronicle(readerCookie).entries).toEqual([])
    getDb().insert(schema.settings).values({ key: chronicle.SHOW_KEY, value: 'everyone' }).run()
    expect(chronicle.listChronicle(readerCookie).entries).toEqual([])
    expect(chronicle.listChronicle(owner).show).toBe('owner')
  })

  it('the shape route answers only for an entry the reader may see, and only with places shown to them', () => {
    chronicle.putEntry(owner, 'trip', general({ shape: { kind: 'route', stops: [{ place: town }, { place: quiet }, { at: [2.5, 41.9], name: { en: 'Hill' } }, { place: port }], unsure: [0] } }))
    chronicle.putEntry(owner, 'spots', general({ shape: { kind: 'places', places: [{ place: town }, { place: quiet }] } }))
    chronicle.putEntry(owner, 'bare', general({ shape: null }))
    expect(chronicle.shapeFor(owner, 'trip').shape).toEqual({ kind: 'route', stops: [{ place: town, name: 'Hill Town Test', lat: 41.2, lon: 1.7 }, { place: quiet, name: 'Quiet Hamlet', lat: 41.6, lon: 0.9 }, { at: [2.5, 41.9], name: { en: 'Hill' } }, { place: port, name: 'Port Test', lat: 41.4, lon: 2.1 }], unsure: [0] })
    expect(() => chronicle.shapeFor(owner, 'bare')).toThrow('not found')
    expect(() => chronicle.shapeFor(owner, 'no-such-key')).toThrow('not found')
    expect(chronicle.listChronicle(owner).entries.find((e) => e.key === 'bare')?.hasShape).toBe(false)
    // The list says what kind of shape each entry has, without sending it.
    expect(Object.fromEntries(chronicle.listChronicle(owner).entries.filter((e) => ['trip', 'spots', 'bare'].includes(e.key)).map((e) => [e.key, e.kind]))).toEqual({ trip: 'route', spots: 'places', bare: null })
    // To a reader the hamlet is a place of a hidden relative: the stop goes, and the leg that replaces it stays unsure.
    const r = chronicle.shapeFor(readerCookie, 'trip').shape
    expect(JSON.stringify(r)).not.toContain('Quiet Hamlet')
    expect(JSON.stringify(r)).not.toContain(quiet)
    expect(r).toEqual({ kind: 'route', stops: [{ place: town, name: 'Hill Town Test', lat: 41.2, lon: 1.7 }, { at: [2.5, 41.9], name: { en: 'Hill' } }, { place: port, name: 'Port Test', lat: 41.4, lon: 2.1 }], unsure: [0] })
    expect(chronicle.shapeFor(readerCookie, 'spots').shape).toEqual({ kind: 'places', places: [{ place: town, name: 'Hill Town Test', lat: 41.2, lon: 1.7 }] })
    // The list never carries a shape at all.
    expect(JSON.stringify(chronicle.listChronicle(owner))).not.toContain('Hill Town Test')
  })
})

describe('the switches under Settings > Map', () => {
  it('a fresh archive starts with both off, and an agent writing the first entry does not turn them on', () => {
    unwritten()
    expect(chronicle.getSwitches(owner)).toEqual({ history: false, chronicle: false, show: 'all', entries: 0 })
    chronicle.putEntry(token('editor', false), 'first', general())
    expect([stored(chronicle.HISTORY_KEY), stored(chronicle.CHRONICLE_KEY)]).toEqual(['off', 'off'])
    expect(chronicle.getSwitches(owner)).toMatchObject({ history: false, chronicle: false, entries: 1 })
  })

  it('an archive whose agents wrote entries before them counts each unwritten switch as on, until the owner flips it', () => {
    chronicle.putEntry(owner, 'war', general())
    unwritten()
    expect(chronicle.getSwitches(owner)).toEqual({ history: true, chronicle: true, show: 'all', entries: 1 })
    expect(lines(readerCookie, 'war')?.length).toBeGreaterThan(0)
    // A later entry keeps them as they are.
    chronicle.putEntry(owner, 'later', general())
    expect(stored(chronicle.HISTORY_KEY)).toBeNull()
    // Flipped, the stored value wins over the rule.
    expect(chronicle.setSwitches(owner, { chronicle: false })).toMatchObject({ history: true, chronicle: false })
    expect(stored(chronicle.CHRONICLE_KEY)).toBe('off')
    expect(chronicle.getSwitches(owner)).toMatchObject({ history: true, chronicle: false, entries: 2 })
  })

  it('the two are independent', () => {
    chronicle.setSwitches(owner, { history: false, chronicle: true })
    expect(chronicle.getSwitches(owner)).toMatchObject({ history: false, chronicle: true })
    chronicle.setSwitches(owner, { history: true, chronicle: false })
    expect(chronicle.getSwitches(owner)).toMatchObject({ history: true, chronicle: false })
    chronicle.setSwitches(owner, { history: true })
    expect(chronicle.getSwitches(owner)).toMatchObject({ history: true, chronicle: false })
  })

  it('only the owner in person sets them: not an editor, a token, a reader or a link', () => {
    const g = guestOf(createShare(owner, { name: 's' }).token)
    for (const a of [editor, readerCookie, token('editor'), token('editor', false), token('reader'), g]) {
      expect(() => chronicle.setSwitches(a, { history: true })).toThrow('forbidden')
    }
  })

  it('a wrong value is refused', () => {
    for (const bad of [{}, { history: 'yes' }, { chronicle: 1 }, { show: 'everyone' }, { history: true, other: true }, null, 'on']) {
      expect(() => chronicle.setSwitches(owner, bad), JSON.stringify(bad)).toThrow()
    }
    expect(chronicle.getSwitches(owner)).toMatchObject({ history: true, chronicle: true, show: 'all' })
  })

  it('off means off for readers, and those who may write it still read and write', () => {
    chronicle.putEntry(owner, 'war', general())
    chronicle.setSwitches(owner, { history: false, chronicle: false })
    for (const [who, a] of Object.entries({ readerCookie, link: guestOf(createShare(owner, { name: 'off' }).token) })) {
      expect(chronicle.getSwitches(a), who).toEqual({ history: false, chronicle: false })
      expect(chronicle.listChronicle(a).entries, who).toEqual([])
      expect(() => chronicle.shapeFor(a, 'war'), who).toThrow('not found')
    }
    // The map stays without it for an editor too; the entries themselves are theirs to read.
    expect(chronicle.getSwitches(editor)).toEqual({ history: false, chronicle: false })
    expect(chronicle.listChronicle(editor).entries.map((e) => e.key)).toEqual(['war'])
    const bot = token('editor')
    expect(chronicle.putEntry(bot, 'more', general())).toEqual({ key: 'more', created: true })
    expect(chronicle.listChronicle(bot).entries.map((e) => e.key).sort()).toEqual(['more', 'war'])
    expect(chronicle.shapeFor(bot, 'war').shape.kind).toBe('zones')
    expect(chronicle.listChronicle(owner).entries.length).toBe(2)
  })

  it('the words alone: readers get the entries but no shape; shapes alone do not expose words', () => {
    chronicle.putEntry(owner, 'war', general())
    chronicle.setSwitches(owner, { history: false, chronicle: true })
    expect(chronicle.listChronicle(readerCookie).entries.map((e) => e.key)).toEqual(['war'])
    expect(() => chronicle.shapeFor(readerCookie, 'war')).toThrow('not found')
    chronicle.setSwitches(owner, { history: true, chronicle: false })
    expect(chronicle.listChronicle(readerCookie).entries.map((e) => e.key)).toEqual(['war'])
    const entry = chronicle.listChronicle(readerCookie).entries[0]
    expect([entry.title, entry.body, entry.link, entry.people]).toEqual([{}, {}, {}, []])
    expect(chronicle.shapeFor(readerCookie, 'war').shape.kind).toBe('zones')
  })

  it('until it is shown to all, readers are told both are off', () => {
    chronicle.putEntry(owner, 'war', general())
    chronicle.setSwitches(owner, { show: 'owner' })
    expect(chronicle.getSwitches(readerCookie)).toEqual({ history: false, chronicle: false })
    expect(chronicle.getSwitches(editor)).toEqual({ history: true, chronicle: true })
    expect(chronicle.getSwitches(token('editor'))).toEqual({ history: true, chronicle: true })
    expect(chronicle.getSwitches(owner)).toEqual({ history: true, chronicle: true, show: 'owner', entries: 1 })
  })
})
