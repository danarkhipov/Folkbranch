// The chronicle's store. Writes enter through the operation registry, and reads go through one visibility gate.
import { eq, getTableColumns, sql } from 'drizzle-orm'
import { z } from 'zod'
import { getDb, schema } from '../db'
import { announceChange } from '../live'
import { endOfDate, isDate, LANGS, mentionedIn, parseDate, textLanguage, type ChronicleList, type ChronicleSwitches, type Entry, type PersonLine, type PlaceRef, type RouteStop, type Shape, type Text } from '../chronicle'
import { may } from '../access/policy'
import { type Actor, isAgent, mutate, newId, OpError, requireAccess, seesOnlyPublic } from './core'
import { getSetting, say, setSetting, tell } from './app-config'
import { getGraph } from './people'
import { listPlaces } from './places'
import { pairUp } from './takes-away'

export const SHOW_KEY = 'chronicleShow'
/** Settings > Map: the entries' shapes drawn on the map, and their words beside it. 'on' or 'off'. */
export const HISTORY_KEY = 'mapHistory'
export const CHRONICLE_KEY = 'mapChronicle'
const SWITCH_KEYS = [HISTORY_KEY, CHRONICLE_KEY]
const MAX_ENTRIES = 300
const MAX_POINTS = 5000
const MAX_SHAPE_BYTES = 4 * 1024 * 1024
const MAX_TEXT_BYTES = 64 * 1024
const utf8Bytes = (text: string) => new TextEncoder().encode(text).byteLength
export const KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Words in any of the app's languages, each checked the same way. */
const langs = (word: z.ZodType<string>) => z.object(Object.fromEntries(LANGS.map((lang) => [lang, word.optional()]))).strict()
const text = (max: number) => langs(z.string().trim().min(1).max(max)).refine((t) => Object.values(t).some(Boolean), 'at least one language')
const date = z.string().refine(isDate, 'a date is YYYY, YYYY-MM or YYYY-MM-DD, between 1000 and 2200')
const round = (v: number) => Math.round(v * 1000) / 1000
const lonLat = z.tuple([z.number().min(-180).max(180), z.number().min(-85).max(85)]).transform(([lon, lat]) => [round(lon), round(lat)] as [number, number])
const ring = z.array(lonLat).min(4)
const outline = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: z.array(ring).min(1) }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring).min(1)) }),
])
const pointsOf = (o: z.infer<typeof outline>) => (o.type === 'Polygon' ? [o.coordinates] : o.coordinates).reduce((n, poly) => n + poly.reduce((m, r) => m + r.length, 0), 0)
const stage = z.object({ at: date, outline, label: lonLat.optional(), hold: z.boolean().optional() })
  .refine((s) => pointsOf(s.outline) <= MAX_POINTS, `at most ${MAX_POINTS} points a stage`)
const zone = z.object({ id: z.string().trim().min(1).max(40), name: text(80), tone: z.union([z.literal(1), z.literal(2), z.literal(3)]), stages: z.array(stage).min(1).max(30) })
  .refine((zn) => zn.stages.every((s, i) => i === 0 || parseDate(s.at) > parseDate(zn.stages[i - 1].at)), 'stages must be in rising order of date')
const placeRef = z.object({ place: z.string().trim().min(1).max(40) })
const freeStop = z.object({ at: lonLat, name: text(80).optional() })
const shape = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('places'), places: z.array(placeRef).min(1).max(60) }),
  z.object({ kind: z.literal('route'), stops: z.array(z.union([placeRef, freeStop])).min(2).max(60), unsure: z.array(z.number().int().min(0)).max(60).optional() })
    .refine((r) => (r.unsure ?? []).every((i) => i < r.stops.length - 1), 'unsure lists legs: 0 to the number of stops minus 2'),
  z.object({ kind: z.literal('zones'), zones: z.array(zone).min(1).max(4) }),
])
const personLine = z.object({ personId: z.string().trim().min(1).max(40), at: date.optional(), text: text(400) })

export const entryInput = z.object({
  from: date,
  to: date.optional(),
  lead: z.boolean().default(false),
  namesPeople: z.boolean().default(false),
  title: text(80),
  body: langs(z.string().max(4000)).default({}),
  link: langs(z.string().max(500).startsWith('https://', 'a link starts with https://')).default({}),
  shape: shape.nullish(),
  people: z.array(personLine).max(200).default([]),
}).strict().refine((e) => !e.to || endOfDate(e.to) > parseDate(e.from), { message: 'to is before from', path: ['to'] })

type Row = typeof schema.chronicle.$inferSelect

/** One relative's line as stored: the year worked out once, on write. */
const storedLine = (l: z.infer<typeof personLine>): PersonLine => ({ personId: l.personId, ...(l.at ? { at: l.at, year: parseDate(l.at) } : {}), text: l.text as Text })

function storedShape(s: z.infer<typeof shape>): Shape {
  if (s.kind !== 'zones') return s as Shape
  return { kind: 'zones', zones: s.zones.map((zn) => ({ ...zn, name: zn.name as Text, stages: zn.stages.map((st) => ({ ...st, year: parseDate(st.at) })) })) }
}

const placeIds = (s: z.infer<typeof shape> | null | undefined): string[] =>
  !s ? [] : s.kind === 'places' ? s.places.map((p) => p.place) : s.kind === 'route' ? s.stops.flatMap((st) => ('place' in st ? [st.place] : [])) : []

/** Creates or replaces a whole entry under its key. The same body twice leaves one entry. */
export function entryVersion(key: string): number | null {
  return getDb().select({ updatedAt: schema.chronicle.updatedAt }).from(schema.chronicle).where(eq(schema.chronicle.key, key)).get()?.updatedAt ?? null
}

/** What an entry holds that the one sent in its place leaves out: words in a language, a link, a relative's line, a part of the shape. */
export function lostFromEntry(key: string, e: z.infer<typeof entryInput>): string[] {
  const old = getDb().select().from(schema.chronicle).where(eq(schema.chronicle.key, key)).get()
  if (!old) return []
  const words = (was: Text, now: Text) => Object.entries(was).filter(([lang, w]) => w?.trim() && !now[lang as keyof Text]?.trim()).map(([lang, w]) => `${w!.slice(0, 80)} (${lang})`)
  const parts = (s: string | null) => { const v = s ? JSON.parse(s) as Shape : null; return !v ? 0 : v.kind === 'zones' ? v.zones.length : v.kind === 'route' ? v.stops.length : v.places.length }
  const now = e.shape ? JSON.stringify(e.shape) : null
  return [
    ...words(JSON.parse(old.title), e.title as Text), ...words(JSON.parse(old.body), e.body as Text), ...words(JSON.parse(old.link), e.link as Text),
    ...pairUp(JSON.parse(old.people) as PersonLine[], e.people as PersonLine[], (a, b) => a.personId === b.personId && JSON.stringify(a.text) === JSON.stringify(b.text), (a, b) => a.personId === b.personId).lost.map((l) => Object.values(l.text)[0] ?? l.personId),
    ...(parts(now) < parts(old.shape) ? [tell('Map')] : []),
  ]
}

export function putEntry(actor: Actor, key: string, raw: unknown, seen?: number | null, preserveMissingPeople = false) {
  requireAccess(actor, 'chronicle.edit')
  if (!KEY.test(key) || key.length > 80) throw new OpError(400, 'key: lower-case words joined by "-", at most 80 characters')
  const e = entryInput.parse(raw)
  const db = getDb()
  // Ids that do not exist are named, so an agent's typo is caught at once.
  const persons = new Set(db.select({ id: schema.persons.id }).from(schema.persons).all().map((r) => r.id))
  const places = new Set(db.select({ id: schema.places.id }).from(schema.places).all().map((r) => r.id))
  const lines = new Set(e.people.map((l) => l.personId))
  const previous = preserveMissingPeople ? db.select({ people: schema.chronicle.people }).from(schema.chronicle).where(eq(schema.chronicle.key, key)).get() : undefined
  const retained = new Set<string>(previous ? (JSON.parse(previous.people) as PersonLine[]).map((l) => l.personId) : [])
  const unknownPeople = [...new Set([...lines].filter((id) => !persons.has(id) && !retained.has(id)))]
  const unknownPlaces = [...new Set(placeIds(e.shape).filter((id) => !places.has(id)))]
  if (unknownPeople.length || unknownPlaces.length) throw new OpError(400, [unknownPeople.length ? `unknown people: ${unknownPeople.join(', ')}` : '', unknownPlaces.length ? `unknown places: ${unknownPlaces.join(', ')}` : ''].filter(Boolean).join('; '))
  // A mention names a relative in words every reader of the entry gets: allowed only where the entry is hidden whole
  // from anyone who cannot see everyone in it.
  const mentioned = [...mentionedIn(e.title), ...mentionedIn(e.body), ...e.people.flatMap((l) => mentionedIn(l.text))]
  if (mentioned.length && !e.namesPeople) throw new OpError(400, 'a person: mention needs namesPeople: true')
  const stray = [...new Set(mentioned.filter((id) => !lines.has(id)))]
  if (stray.length) throw new OpError(400, `mentioned but not in people: ${stray.join(', ')}`)
  const savedShape = e.shape ? JSON.stringify(storedShape(e.shape)) : null
  if (savedShape && utf8Bytes(savedShape) > MAX_SHAPE_BYTES) {
    const oldShape = db.select({ shape: schema.chronicle.shape }).from(schema.chronicle).where(eq(schema.chronicle.key, key)).get()?.shape
    if (savedShape !== oldShape) throw new OpError(413, 'shape is too large: at most 4 MiB')
  }
  const now = Date.now()
  const values = {
    fromYear: parseDate(e.from), toYear: endOfDate(e.to ?? e.from), dateFrom: e.from, dateTo: e.to ?? '',
    lead: e.lead ? 1 : 0, namesPeople: e.namesPeople ? 1 : 0,
    title: JSON.stringify(e.title), body: JSON.stringify(e.body), link: JSON.stringify(e.link),
    shape: savedShape,
    shapeKind: e.shape?.kind ?? null,
    people: JSON.stringify(e.people.map(storedLine)),
    // A token's name is arbitrary and must not look like an attribution to a relative.
    updatedBy: isAgent(actor) ? '' : actor.name,
  }
  const t = schema.chronicle
  const textBytes = (v: { title: string; body: string; link: string; people: string }) =>
    utf8Bytes(v.title) + utf8Bytes(v.body) + utf8Bytes(v.link) + utf8Bytes(v.people)
  const size = textBytes(values)
  if (size > MAX_TEXT_BYTES) {
    const old = db.select({ title: t.title, body: t.body, link: t.link, people: t.people }).from(t).where(eq(t.key, key)).get()
    if (!old || size > textBytes(old)) throw new OpError(413, 'chronicle text is too large: at most 64 KiB')
  }
  const created = mutate(actor, { summary: `${say('Chronicle')}: ${key}`, personIds: [...lines], silentWhenUnchanged: true }, (c) => {
    const old = db.select().from(t).where(eq(t.key, key)).get()
    if (seen !== undefined && (old?.updatedAt ?? null) !== seen) throw new OpError(409, 'Chronicle entry changed since it was read')
    if (old) {
      // Attribution changes only when content changes; an identical retry is not a new edit.
      const { updatedBy: _by, ...content } = values
      void _by
      if (Object.entries(content).every(([field, value]) => old[field as keyof typeof old] === value)) return false
      // Later than before, always: the browser keeps a shape by its entry's time.
      c.update('chronicle', old.id, { ...values, updatedAt: Math.max(now, old.updatedAt + 1) })
      return false
    }
    const count = db.select({ n: sql<number>`count(*)` }).from(t).get()?.n ?? 0
    if (count >= MAX_ENTRIES) throw new OpError(400, `at most ${MAX_ENTRIES} entries`)
    // An archive's first entry: the switches the owner never touched are written off here, so an agent filling the
    // chronicle never turns it on by itself (an unwritten switch counts as on only where entries came before them).
    if (!count) for (const k of SWITCH_KEYS) if (getSetting(k) === null) setSetting(k, 'off')
    c.insert('chronicle', { id: newId(), key, ...values, createdBy: values.updatedBy, createdAt: now, updatedAt: now })
    return true
  })
  return { key, created }
}

export function deleteEntry(actor: Actor, key: string, seen?: number | null) {
  requireAccess(actor, 'chronicle.delete')
  mutate(actor, { summary: `${say('Delete a chronicle entry')}: ${key}` }, (c) => {
    const row = getDb().select({ id: schema.chronicle.id, updatedAt: schema.chronicle.updatedAt }).from(schema.chronicle).where(eq(schema.chronicle.key, key)).get()
    if (seen !== undefined && (row?.updatedAt ?? null) !== seen) throw new OpError(409, 'Chronicle entry changed since it was read')
    if (!row) throw new OpError(404, 'not found')
    c.remove('chronicle', row.id)
  })
}

/** Owner-only editing keeps shapes, people and translations the form does not change. */
export function entryForEditing(actor: Actor, key: string) {
  requireAccess(actor, 'chronicle.form')
  const row = getDb().select().from(schema.chronicle).where(eq(schema.chronicle.key, key)).get()
  if (!row) throw new OpError(404, 'not found')
  const entry = { from: row.dateFrom, ...(row.dateTo ? { to: row.dateTo } : {}), lead: !!row.lead, namesPeople: !!row.namesPeople,
    title: JSON.parse(row.title), body: JSON.parse(row.body), link: JSON.parse(row.link), shape: row.shape ? JSON.parse(row.shape) : null, people: JSON.parse(row.people) }
  return { entry, updatedAt: row.updatedAt }
}

const editInput = z.object({ seen: z.number(), from: date.optional(), to: date.nullable().optional(), title: langs(z.string().trim().min(1).max(80)).optional(), body: langs(z.string().max(4000)).optional() }).strict()
export function editEntry(actor: Actor, key: string, raw: unknown) {
  const current = entryForEditing(actor, key)
  const v = editInput.parse(raw)
  const entry = { ...current.entry, ...(v.from !== undefined ? { from: v.from } : {}), ...(v.to !== undefined ? { to: v.to ?? undefined } : {}),
    title: { ...current.entry.title, ...v.title }, body: { ...current.entry.body, ...v.body } }
  return putEntry(actor, key, entry, v.seen, true)
}

const switchesInput = z.object({ history: z.boolean().optional(), chronicle: z.boolean().optional(), show: z.enum(['owner', 'all']).optional() }).strict()
  .refine((v) => Object.keys(v).length > 0, 'history, chronicle or show')

/**
 * The owner's switches under Settings > Map: the shapes on the map (`history`), the words beside it (`chronicle`), and
 * who sees them (`show`: 'owner', the default, for the owner and the editors, or everyone, each through the filter below). Any of the three.
 */
export function setSwitches(actor: Actor, raw: unknown): ChronicleSwitches {
  requireAccess(actor, 'visibility.edit')
  const v = switchesInput.parse(raw)
  if (v.history !== undefined) setSetting(HISTORY_KEY, v.history ? 'on' : 'off')
  if (v.chronicle !== undefined) setSetting(CHRONICLE_KEY, v.chronicle ? 'on' : 'off')
  if (v.show) setSetting(SHOW_KEY, v.show)
  announceChange('chronicle')
  return getSwitches(actor)
}

const showing = (): 'owner' | 'all' => (getSetting(SHOW_KEY) === 'all' ? 'all' : 'owner')
const entryCount = () => getDb().select({ n: sql<number>`count(*)` }).from(schema.chronicle).get()?.n ?? 0
/** A switch as stored; one never written counts as on where entries were written before it (an archive from before Settings > Map). */
function switchOn(key: string, entries = entryCount): boolean {
  const v = getSetting(key)
  return v === null ? entries() > 0 : v === 'on'
}
/** Whoever chooses who sees the chronicle, their assistant included. */
const isOwner = (a: Actor) => may(a, 'settings.edit')
/** Whoever may write entries sees them, shown to others or not: nobody writes into the dark. */
const seesDrafts = (a: Actor) => may(a, 'chronicle.edit')
/** Whether this person is shown the chronicle at all: those who may write it always, others when it is on for them. */
const shownTo = (a: Actor) => seesDrafts(a) || showing() === 'all'

/** The switches as this person gets them, so a page that would show nothing never asks for the entries. */
export function getSwitches(actor: Actor): ChronicleSwitches {
  let n: number | null = null
  const count = () => (n ??= entryCount())
  const history = switchOn(HISTORY_KEY, count), chronicle = switchOn(CHRONICLE_KEY, count)
  if (isOwner(actor)) return { history, chronicle, show: showing(), entries: count() }
  return shownTo(actor) ? { history, chronicle } : { history: false, chronicle: false }
}

/** The rows this person may have, each with only the lines of relatives shown to them. The one gate. */
type Listed = Omit<Row, 'shape'> & { hasShape: number }
function* visibleRows(actor: Actor, key?: string): Generator<{ row: Listed; people: PersonLine[] }> {
  // Off means off for everyone but those who write it and the owner who turns it on.
  if (!seesDrafts(actor) && (!shownTo(actor) || !(switchOn(HISTORY_KEY) || switchOn(CHRONICLE_KEY)))) return
  const graph = getGraph(actor)
  // In the graph and not masked: someone outside a link's view is not there at all, someone living is an empty card.
  const visible = new Set(graph.persons.filter((p) => !p.hidden).map((p) => p.id))
  const t = schema.chronicle
  // Lists never load the potentially large outlines; one shape request reads only its own row.
  const { shape: _shape, ...columns } = getTableColumns(t)
  void _shape
  // Alias schema-derived columns so the native iterator returns the same names as Drizzle, one row at a time.
  const aliased = Object.fromEntries(Object.entries(columns).map(([name, column]) => [name, sql`${column}`.as(name)]))
  const query = getDb().select({ ...aliased, hasShape: sql<number>`${t.shape} is not null`.as('hasShape') }).from(t).where(key === undefined ? undefined : eq(t.key, key)).orderBy(t.fromYear).toSQL()
  const rows = getDb().$client.prepare(query.sql).iterate(...query.params) as Iterable<Listed>
  for (const row of rows) {
    let all: PersonLine[]
    try {
      all = JSON.parse(row.people) as PersonLine[]
      const title = JSON.parse(row.title), body = JSON.parse(row.body)
      if (!z.array(personLine).safeParse(all).success || !text(80).safeParse(title).success || !langs(z.string().max(4000)).safeParse(body).success || !z.record(z.string(), z.string()).safeParse(JSON.parse(row.link)).success) continue
      const mentions = [...mentionedIn(title), ...mentionedIn(body), ...all.flatMap((line) => mentionedIn(line.text))]
      const listed = new Set(all.map((line) => line.personId))
      if (!isOwner(actor) && mentions.length && (!row.namesPeople || mentions.some((id) => !listed.has(id)))) continue
    } catch {
      continue
    }
    const people = isOwner(actor) ? all : all.filter((l) => visible.has(l.personId))
    // A restricted link must not receive words about people outside its view.
    if (actor.guest?.only && all.some((l) => !actor.guest!.only!.has(l.personId))) continue
    // An entry whose own words name relatives goes whole or not at all.
    if (row.namesPeople && people.length !== all.length) continue
    yield { row, people }
  }
}

const KINDS = new Set(['places', 'route', 'zones'])
const safeLinks = (raw: string): Text => Object.fromEntries(Object.entries(JSON.parse(raw) as Record<string, string>).filter(([, value]) => {
  try { return new URL(value).protocol === 'https:' } catch { return false }
}))
const toEntry = (actor: Actor, row: Listed, people: PersonLine[]): Entry => ({
  key: row.key, from: row.dateFrom, to: row.dateTo, fromYear: row.fromYear, toYear: row.toYear,
  lead: !!row.lead, namesPeople: !!row.namesPeople,
  title: JSON.parse(row.title), body: JSON.parse(row.body), link: safeLinks(row.link),
  hasShape: !!row.hasShape, kind: row.shapeKind && KINDS.has(row.shapeKind) ? (row.shapeKind as Entry['kind']) : null, people: [...people].sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity)),
  // An account's name can be a living relative's: a reader is not told who wrote it.
  by: seesOnlyPublic(actor) ? '' : row.updatedBy,
  updatedAt: row.updatedAt,
})

export function listChronicle(actor: Actor, display?: { lang: string; archiveLang: string }): ChronicleList {
  const wordsVisible = seesDrafts(actor) || switchOn(CHRONICLE_KEY)
  const entries: Entry[] = []
  for (const { row, people } of visibleRows(actor)) {
    const entry = toEntry(actor, row, people)
    if (!wordsVisible) entries.push({ ...entry, title: {}, body: {}, link: {}, people: [], by: '' })
    else if (display) {
      const selected = (text: Text): Text => { const code = textLanguage(text, display.lang, display.archiveLang); return code ? { [code]: text[code] } : {} }
      entries.push({ ...entry, title: selected(entry.title), body: selected(entry.body), link: selected(entry.link), people: entry.people.map((line) => ({ ...line, text: selected(line.text) })) })
    }
    else entries.push(entry)
  }
  return isOwner(actor) ? { show: showing(), entries } : { entries }
}

/** An entry's shape with the register's names and points in it, for whoever may see the entry; otherwise 404. */
export function shapeFor(actor: Actor, key: string): { shape: Shape } {
  if (!seesDrafts(actor) && !switchOn(HISTORY_KEY)) throw new OpError(404, 'not found')
  const found = [...visibleRows(actor, key)][0]
  if (!found?.row.hasShape) throw new OpError(404, 'not found')
  const raw = getDb().select({ shape: schema.chronicle.shape }).from(schema.chronicle).where(eq(schema.chronicle.key, key)).get()?.shape
  if (!raw) throw new OpError(404, 'not found')
  let s: Shape
  try { s = JSON.parse(raw) as Shape } catch { throw new OpError(404, 'not found') }
  if (!shape.safeParse(s).success) throw new OpError(404, 'not found')
  if (s.kind === 'zones') return { shape: s }
  // A reader gets only the places shown to them (listPlaces): a town can be all that is left of a hidden relative.
  const known = new Map((seesOnlyPublic(actor) ? listPlaces(actor) : getDb().select().from(schema.places).all()).map((p) => [p.id, p]))
  const fill = (r: PlaceRef): PlaceRef | null => {
    const p = known.get(r.place)
    if (!p) return null
    return { place: r.place, name: p.name, ...(p.lat !== null && p.lon !== null ? { lat: p.lat, lon: p.lon } : {}) }
  }
  if (s.kind === 'places') return { shape: { kind: 'places', places: s.places.map(fill).filter((p): p is PlaceRef => !!p) } }
  // A stop left out joins the legs either side of it; a leg is unsure if either was.
  const stops: RouteStop[] = [], unsure = new Set<number>(), was = new Set(s.unsure ?? [])
  let doubt = false
  s.stops.forEach((st, i) => {
    const kept = 'place' in st ? fill(st) : st
    if (i > 0 && was.has(i - 1)) doubt = true
    if (!kept) return
    if (doubt && stops.length) unsure.add(stops.length - 1)
    doubt = false
    stops.push(kept)
  })
  return { shape: { kind: 'route', stops, ...(unsure.size ? { unsure: [...unsure] } : {}) } }
}
