import { eq } from 'drizzle-orm'
import { parseGedcom, placeholders, unreadTags, writeGedcom } from '../gedcom'
import type { Certainty, Fact, Marker, Source } from '../types'
import { graphForModel } from './agent-view'
import { markerImporter, ownMarkerKinds } from './genogram'
import { currentTieRules, tieImporter, tieKindRows } from './ties'
import { tieDef, tieShownToReaders } from '../genogram-ties'
import { catalogueMarker, markerRules, shownToReaders, uniteMarkers } from '../genogram'
import { translate } from '../i18n'
import { isPrivate, presumedLiving } from '../life'
import { foldText } from '../util/fold'
import { yearOf, EMPTY_TREE } from '../types'
import { peopleWords } from '../names'
import { type Actor, type Changes, dropStoriesAboutNobody, isAgent, mutate, newId, OpError, requireAccess, seesOnlyPublic, settlePages } from './core'
import { assertAgentKeepsVisibility } from './privacy'
import { addParent, addUnion, getGraph, insertPerson, linksToCheck, normalize } from './people'
import { accountsLetGo, matchPeople, matchReport, standIn } from './gedcom-match'
import { getDb, schema } from '../db'
import { keptNotes, pageNotes, writeText } from './gedcom-text'
import { archiveLang, say, tell } from './settings'
import { fileLoops } from './gedcom-loops'
import { findPlace, onMap, placeMatches } from '../places'
import { parseRange, parseStored } from '../dates-format'
import { decodeText, isTextEncoding } from '../gedcom-encoding'
import { MAX_TREE_CHARS, MAX_TREE_MB } from '../import-formats'
import { listPlaces, toPlace } from './places'
import type { Imported } from '../gedcom'
import { isGrampsXml, parseGramps } from '../gramps'
import type { Lang } from '../types'
import { pagesReplaced } from '../live'
import { rotateArchiveEpoch } from '../sync-server/epoch'

/** A GEDCOM file or Gramps' own XML: both arrive as text and are read into one shape. */
const readTree = (text: string, lang?: Lang) => {
  assertSize(text.length, MAX_TREE_CHARS)
  return isGrampsXml(text) ? parseGramps(text, lang) : parseGedcom(text, lang)
}
function assertSize(length: number, most: number) {
  if (length > most) throw new OpError(413, tell('The file is larger than {n} MB, the largest this app reads', { n: MAX_TREE_MB }))
}

/**
 * The text of an uploaded tree file, in any of the encodings genealogy programs write. `encoding` is what the sender
 * chose. With `strict`, a file whose encoding cannot be told is refused: names are never stored garbled in silence.
 */
export function uploadedTree(body: ArrayBuffer, encoding?: string | null, strict = false) {
  // Two bytes to a letter at most (UTF-16), so this much is too large before it is decoded.
  assertSize(body.byteLength, MAX_TREE_CHARS * 2)
  const read = decodeText(new Uint8Array(body), isTextEncoding(encoding) ? encoding : undefined)
  if (strict && !read.sure) throw new OpError(400, tell('The text encoding of this file cannot be told for certain. Choose it, or save the file as UTF-8'))
  return read.text
}
const pointCount = (g: Imported) => g.places.filter((p) => p.lat !== null && p.lon !== null).length


export function previewGedcom(actor: Actor, text: string) {
  requireAccess(actor, 'editors.read')
  const g = readTree(text)
  const known = new Set(getGraph(actor).persons.map((p) => foldText(`${p.givenName} ${p.surname}`)))
  const found = matchPeople(g)
  const report = matchReport(g, found), loops = previewLoops(g, found)
  return {
    version: g.version,
    // A family with no parent in the file gains a card "?", and the count says so before the import.
    persons: g.persons.length + placeholders(g),
    families: g.families.length,
    sample: g.persons.slice(0, 6).map((p) => [p.givenName, p.surname].filter(Boolean).join(' ')),
    existing: g.persons.filter((p) => known.has(foldText(`${p.givenName} ${p.surname}`))).length,
    unread: g.unread ?? unreadTags(text),
    // Places the file gives a point for: they will be on the map without anyone typing it.
    points: pointCount(g),
    format: isGrampsXml(text) ? 'gramps' : 'gedcom',
    people: g.persons.map((p) => ({ xref: p.xref, name: [p.givenName, p.patronymic, p.surname].filter(Boolean).join(' '), year: yearOf(p.birthDate) })),
    ...loops,
    media: g.persons.flatMap((p) => p.media.map((m) => ({ xref: p.xref, ...m }))),
    ...report,
    // A link that will not be made is not a new link.
    newLinks: report.newLinks - loops.mergeLoops.length,
  }
}

/** The links that will not be made: with the file alone (add, replace), and when it is merged into the archive. */
function previewLoops(g: Imported, found: ReturnType<typeof matchPeople>) {
  const known = new Set(g.persons.map((p) => p.xref))
  return {
    loops: fileLoops(g, (xref) => (known.has(xref) ? xref : undefined), false).loops,
    mergeLoops: fileLoops(g, (xref) => (known.has(xref) ? found.get(xref)?.row.id ?? xref : undefined), true).loops,
  }
}

export type ImportMode = 'add' | 'merge' | 'replace'
const list = <T>(s: string | null) => JSON.parse(s ?? '[]') as T[]
const unite = <T>(a: T[], b: T[], key: (x: T) => string) => { const seen = new Set(a.map(key)); return [...a, ...b.filter((x) => !seen.has(key(x)))] }
// One date written two ways ("12.03.1890" from an older import, "1890-03-12" now) is one date.
const sameFact = (f: Fact) => JSON.stringify([f.kind, parseStored(f.date) ?? parseRange(f.date) ?? f.date, f.place, f.note])
// By what it says: a file's source has no id to compare with the card's.
const sameSource = (s: Source) => JSON.stringify([s.title, s.ref ?? '', s.page ?? '', s.url ?? ''])

// QUAY: 3 and 2 are direct and secondary evidence, 1 questionable, 0 unreliable.
function certaintyOf(quality: number | null): Certainty {
  if (quality === null) return 'family'
  return quality >= 2 ? 'documented' : quality === 1 ? 'family' : 'assumed'
}

export function importGedcom(actor: Actor, text: string, mode: ImportMode = 'add') {
  requireAccess(actor, mode === 'replace' ? 'tree.replace' : 'tree.import')
  const g = readTree(text, archiveLang())
  const gramps = isGrampsXml(text)
  // A truncated download or the wrong file has no INDI at all: replacing with it would empty the archive.
  // "Delete the whole chart" says so with a file of nothing but its first and last line, which no truncated download is.
  if (mode === 'replace' && !g.persons.length && text !== EMPTY_TREE) throw new OpError(400, tell('The file names nobody: replacing with it would empty the archive'))
  // Two records with one id would make every link point at whichever came last, with no warning.
  const xrefs = new Set<string>()
  const repeated = new Set<string>()
  for (const p of g.persons) {
    if (!p.xref) continue
    if (xrefs.has(p.xref)) repeated.add(p.xref)
    xrefs.add(p.xref)
  }
  if (repeated.size) throw new OpError(400, `${tell('Record numbers repeat in the file')}: ${[...repeated].join(', ')}`)
  const db = getDb()
  const verb = mode === 'replace' ? 'Replace the tree with a file' : mode === 'merge' ? 'Merge with a file' : gramps ? 'Import Gramps' : 'Import GEDCOM_noun'
  const found = mode === 'merge' ? matchPeople(g) : new Map()
  // A family without parents gains a card "?" so its children stay siblings; it is new like the rest.
  const total = g.persons.length + placeholders(g)
  const oldCount = mode === 'replace' ? db.select({ id: schema.persons.id }).from(schema.persons).all().length : 0
  // Whether the cards came in new, merged into existing ones or replaced the whole tree, and how many of each.
  const counts = mode === 'replace'
    ? ` · ${say('Deleted')}: ${oldCount} · ${say('new')}: ${total}`
    : mode === 'merge'
      ? ` · ${say('new')}: ${total - found.size} · ${say('updated')}: ${found.size}`
      : ` · ${say('new')}: ${total}`
  const personIds: string[] = []
  const points = pointCount(g) ? ` · ${say('place points from the file')}: ${pointCount(g)}` : ''
  const replacedPages = mode === 'replace' ? db.select({ id: schema.pages.id }).from(schema.pages).all().map((p) => p.id) : []
  const meta = { summary: `${say(verb)}: ${peopleWords(total, archiveLang())}${counts}${points}`, personIds }
  const done = mutate(actor, meta, (c) => {
    const ids = new Map<string, string>()
    const markers = markerImporter(c)
    if (mode === 'replace') {
      for (const [table, rows] of [
        ['parentChild', db.select({ id: schema.parentChild.id }).from(schema.parentChild).all()],
        ['unions', db.select({ id: schema.unions.id }).from(schema.unions).all()],
        ['ties', db.select({ id: schema.ties.id }).from(schema.ties).all()],
        ['mediaTags', db.select({ id: schema.mediaTags.id }).from(schema.mediaTags).all()],
        ['pages', db.select({ id: schema.pages.id }).from(schema.pages).all()],
        ['storyPeople', db.select({ id: schema.storyPeople.id }).from(schema.storyPeople).all()],
        ['contacts', db.select({ id: schema.contacts.id }).from(schema.contacts).all()],
        ['persons', db.select({ id: schema.persons.id }).from(schema.persons).all()],
      ] as const) for (const r of rows) { c.remove(table, r.id); if (table === 'persons') personIds.push(r.id) }
      dropStoriesAboutNobody(c)
      accountsLetGo(c)
    }
    for (const p of g.persons) {
      const same = found.get(p.xref)
      if (same) {
        // The card already here keeps what it has; the file only fills the gaps and adds what is new.
        const row = same.row
        const gaps: Record<string, string> = {}
        for (const k of ['patronymic', 'maidenName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace'] as const) if (!row[k] && p[k]) gaps[k] = p[k]
        if (row.sex === 'U' && p.sex !== 'U') gaps.sex = p.sex
        const names = unite(row.otherNames ? row.otherNames.split(', ') : [], p.otherNames ? p.otherNames.split(', ') : [], (x) => x.toLowerCase()).join(', ')
        // A file brought in by an agent cannot show a living card by giving it a death.
        assertAgentKeepsVisibility(actor, row, { ...gaps, ...(p.dead ? { living: false } : {}) })
        c.update('persons', row.id, {
          ...normalize({ ...gaps, otherNames: names, facts: unite(list<Fact>(row.facts), p.facts, sameFact), sources: unite(list<Source>(row.sources), p.sources, sameSource), markers: uniteMarkers(list<Marker>(row.markers), markers(p.markers ?? [])) }),
          ...(gaps.deathDate || p.dead ? { living: false } : {}),
        })
        ids.set(p.xref, row.id)
        personIds.push(row.id)
        writeText(c, actor, row.id, p)
        continue
      }
      const living = presumedLiving(yearOf(p.birthDate), { date: p.deathDate, dead: p.dead })
      const id = insertPerson(c, {
        givenName: p.givenName, surname: p.surname, maidenName: p.maidenName, patronymic: p.patronymic, otherNames: p.otherNames, sex: p.sex, facts: p.facts, sources: p.sources,
        birthDate: p.birthDate, birthPlace: p.birthPlace, deathDate: p.deathDate, deathPlace: p.deathPlace, keepPrivate: p.keepPrivate, noChildren: p.noChildren, neverMarried: p.neverMarried,
        living, certainty: certaintyOf(p.quality), markers: markers(p.markers ?? []),
      })
      ids.set(p.xref, id)
      personIds.push(id)
      writeText(c, actor, id, p)
    }
    // Godparents and witnesses named by their place in the file now point at their cards.
    const mapId = (x: string | null | undefined) => (x ? ids.get(x) ?? (xrefs.has(x) ? null : x) : null)
    for (const p of g.persons) {
      if (!p.facts.some((f) => f.people?.some((x) => x.personId))) continue
      const id = ids.get(p.xref)!
      const facts = list<Fact>(db.select({ f: schema.persons.facts }).from(schema.persons).where(eq(schema.persons.id, id)).get()!.f).map((f) => (f.people ? { ...f, people: f.people.map((x) => ({ ...x, personId: mapId(x.personId) })) } : f))
      c.update('persons', id, { facts: JSON.stringify(facts) })
    }
    // A link that would make someone their own ancestor is left out, and named in the history and the answer.
    const { loops, skipped } = fileLoops(g, (xref) => ids.get(xref), mode === 'merge')
    if (loops.length) meta.summary += ` · ${say('Not linked, so that nobody is their own ancestor')}: ${loops.slice(0, 3).map((l) => `${l.parent} → ${l.child}`).join(', ')}${loops.length > 3 ? ` (+${loops.length - 3})` : ''}`
    for (const f of g.families) {
      let a = f.husb && ids.get(f.husb)
      const b = f.wife && ids.get(f.wife)
      // Exports with hidden people can drop both parents; a placeholder keeps the children siblings.
      const placeholder = !a && !b && f.children.length > 1
      if (placeholder) {
        // Read again, the file finds the stand-in it made before.
        a = mode === 'merge' ? standIn(f.children.flatMap((ch) => ids.get(ch.xref) ?? [])) : undefined
        if (!a) { a = insertPerson(c, { givenName: '?', living: false, certainty: 'assumed' }); personIds.push(a) }
      }
      if (a && b) addUnion(c, a, b, f.kind, f.date, f.end, f.place, undefined, f.endKind)
      for (const ch of f.children) {
        const cid = ids.get(ch.xref)
        if (!cid) continue
        const kind = ch.adopted ? 'adopted' : ch.foster ? 'foster' : ch.step ? 'step' : 'birth'
        if (a && !skipped(a, cid)) addParent(c, a, cid, kind, placeholder ? 'assumed' : 'family')
        if (b && !skipped(b, cid)) addParent(c, b, cid, kind, 'family')
      }
    }
    // Relationship lines once every person has a card: a line to someone the file does not have is left out and counted.
    const { dropped } = tieImporter(c, { unite: mode === 'merge' })(g.persons.flatMap((p) => (p.ties ?? []).map((tie) => ({ from: p.xref, tie }))), (xref) => ids.get(xref))
    meta.summary += linksToCheck(c.list)
    const placed = filePoints(c, g.places, say(gramps ? 'Point from the Gramps file' : 'Point from the GEDCOM file'))
    return { persons: total, families: g.families.length, merged: found.size, ids: Object.fromEntries(ids), places: placed, ...(dropped ? { droppedTies: dropped } : {}), ...(loops.length ? { loops } : {}) }
  })
  if (mode === 'replace') {
    // Every page of the old tree is gone, and pages open in browsers (or kept offline) belong to it: a new epoch for the archive's changes and for each page's shared state, so none of it is merged into what the file brought.
    rotateArchiveEpoch()
    pagesReplaced(replacedPages)
  }
  return done
}

/**
 * The points a file gives its places, written to the archive's place records in the same change as the people, so one
 * undo takes both back. A record with no point gets the file's; a place with no record gets one; a point already in the
 * archive is kept, since someone chose it here; a text two records answer to is left for a person to settle.
 * A Gramps file also gives places without a point, what each is part of and its other names: a new record takes them,
 * and one already here gains the names it lacks and a parent where it has none.
 */
function filePoints(c: Changes, points: Imported['places'], credit: string) {
  const all = getDb().select().from(schema.places).all().map(toPlace)
  const out = { filled: 0, created: 0, kept: 0, ambiguous: 0 }
  // The record each text of the file came to mean, so a place finds its parent even when the name is common.
  const recordOf = new Map<string, string>()
  for (const pt of points) {
    const hasPoint = pt.lat !== null && pt.lon !== null
    const parentId = pt.parent ? recordOf.get(pt.parent) ?? null : null
    const place = findPlace(pt.text, all)
    if (place) {
      recordOf.set(pt.text, place.id)
      const known = new Set([place.name, ...place.otherNames.map((n) => n.name)].map((n) => n.toLowerCase()))
      const names = (pt.otherNames ?? []).filter((n) => !known.has(n.name.toLowerCase()))
      const more = {
        ...(names.length ? { otherNames: JSON.stringify([...place.otherNames, ...names].slice(0, 30)) } : {}),
        ...(!place.parentId && parentId && parentId !== place.id ? { parentId } : {}),
      }
      if (onMap(place) || !hasPoint) {
        if (hasPoint) out.kept++
        if (Object.keys(more).length) { c.update('places', place.id, { ...more, updatedAt: Date.now() }); Object.assign(place, { ...more, otherNames: [...place.otherNames, ...names] }) }
        continue
      }
      c.update('places', place.id, { ...more, lat: pt.lat, lon: pt.lon, note: [place.note, credit].filter(Boolean).join('\n').slice(0, 2000), updatedAt: Date.now() })
      out.filled++
      continue
    }
    if (placeMatches(pt.text, all).length > 1) { if (hasPoint) out.ambiguous++; continue }
    const row = {
      id: newId(), name: (pt.name ?? pt.text).slice(0, 160), kind: (pt.kind ?? '').slice(0, 60), parentId,
      otherNames: JSON.stringify((pt.otherNames ?? []).slice(0, 30)), lat: pt.lat, lon: pt.lon, note: hasPoint ? credit : '', updatedAt: Date.now(),
    }
    c.insert('places', row)
    recordOf.set(pt.text, row.id)
    // Two texts of the file may name one new record: "Anson" and "Anson, Somerset" find the first one made.
    all.push(toPlace(row))
    out.created++
  }
  return out
}

export function exportGedcom(actor: Actor, hideLiving: boolean, version: '5.5.1' | '7.0' = '5.5.1', includeHealth = false) {
  settlePages()
  const original = getGraph(actor)
  const full = isAgent(actor) ? graphForModel(original) : original
  // A reader's file has no card at all for someone they may not see, not even an unnamed one: a "Living" record with its family links would say who is there.
  const hidden = new Set(full.persons.filter((p) => p.hidden).map((p) => p.id))
  const seen = seesOnlyPublic(actor) ? { ...full, persons: full.persons.filter((p) => !p.hidden), parentChild: full.parentChild.filter((l) => !hidden.has(l.parentId) && !hidden.has(l.childId)), unions: full.unions.filter((u) => !hidden.has(u.aId) && !hidden.has(u.bId)) } : full
  // A file with living relatives hidden is meant to be passed on, as the printed chart is: it keeps only the markers a
  // reader may see, except for health markers explicitly requested by an editor.
  const kinds = ownMarkerKinds()
  const rules = hideLiving ? markerRules(kinds) : null
  const ownHealth = new Set(kinds.filter((k) => !k.builtin && k.category === 'health').map((k) => k.id))
  const marked = { ...seen, persons: seen.persons.map((p) => !p.markers?.length ? p : {
    ...p,
    markers: p.markers.filter((m) => {
      if (catalogueMarker(m.kind)?.category === 'health' || ownHealth.has(m.kind)) return includeHealth && !seesOnlyPublic(actor)
      return !rules || shownToReaders(m, p, rules)
    }),
  }) }
  // And only the relationship lines a reader may see, between two people the file names.
  const tieRules = hideLiving ? currentTieRules() : null
  const unseen = new Set(marked.persons.filter((p) => isPrivate(p) || p.hidden).map((p) => p.id))
  const byId = new Map(marked.persons.map((p) => [p.id, p]))
  const graph = tieRules ? { ...marked, ties: (marked.ties ?? []).filter((t) => tieShownToReaders(t, unseen, byId, tieRules)) } : marked
  // Readers never get living relatives, whatever the checkbox says.
  // Points go out with the places they belong to, as GEDCOM's MAP, so Gramps, webtrees or RootsMagic draw them too.
  // A kind of the archive's own goes out under its label; the catalogue's in the archive's language.
  const own = new Map(kinds.filter((k) => !k.builtin).map((k) => [k.id, k.label]))
  const markerLabel = (kind: string) => { const c = catalogueMarker(kind); return c ? translate(archiveLang(), c.label) : own.get(kind) ?? kind }
  const ownTies = new Map(tieKindRows().filter((k) => !k.builtin).map((k) => [k.id, k.label ?? k.id]))
  const tieLabel = (kind: string) => { const d = tieDef(kind); return d ? translate(archiveLang(), d.label) : ownTies.get(kind) ?? kind }
  const hide = hideLiving || seesOnlyPublic(actor)
  return writeGedcom(graph, { hideLiving: hide, version, source: 'Folkbranch', pageWord: say('p.'), lang: archiveLang(), places: listPlaces(actor), markerLabel, tieLabel, ...(hide ? {} : { notes: pageNotes(), ...(isAgent(actor) ? {} : { kept: keptNotes() }) }) })
}
