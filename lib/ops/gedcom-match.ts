// Which people in a file are already in the archive. Cautious on purpose: a wrong match would fold two
// people into one card, so only a clear, single candidate counts and anything doubtful stays a new card.
import { and, eq } from 'drizzle-orm'
import { getDb, schema } from '../db'
import { parseStored } from '../dates-format'
import { standInFamilies, type Imported, type ImportedPerson } from '../gedcom'
import { personName, yearOf } from '../types'
import { samePerson } from '../same-person'
import { foldText } from '../util/fold'
import type { Changes } from './core'

type Row = typeof schema.persons.$inferSelect

/**
 * xref in the file → id of the card it would join. First those a name settles, with a surname on both sides; then those
 * whose family settles it, so that a file read twice does not add again a person known by one name.
 */
export function matchPeople(g: Imported) {
  const rows = getDb().select().from(schema.persons).all()
  const found = new Map<string, Match>()
  byName(g, rows, found)
  if (found.size < g.persons.length) byFamily(g, rows, found)
  return found
}
type Match = { row: Row; score: number }

/** Only a sure match folds two cards; among several the one that agrees on more is taken. */
function byName(g: Imported, rows: Row[], found: Map<string, Match>) {
  // Told apart by given name, surname and birth year before any pair is weighed: a large file into a large archive would
  // otherwise compare every namesake with every other.
  const index = new Map<string, Map<number, Row[]>>()
  for (const row of rows) for (const surname of new Set([foldText(row.surname), foldText(row.maidenName)])) {
    if (!surname) continue
    const key = `${foldText(row.givenName)}|${surname}`
    const years = index.get(key) ?? new Map<number, Row[]>()
    index.set(key, years)
    const year = row.birthYear ?? 0
    years.set(year, [...(years.get(year) ?? []), row])
  }
  const taken = new Map<string, number>()
  for (const p of g.persons) {
    const year = yearOf(p.birthDate), given = foldText(p.givenName), patronymic = foldText(p.patronymic)
    const near = new Set<Row>()
    for (const surname of [foldText(p.surname), foldText(p.maidenName)]) {
      const years = surname && index.get(`${given}|${surname}`)
      // A sure match has the same birth year, or none on one side.
      if (years) for (const list of year ? [years.get(year), years.get(0)] : years.values()) for (const row of list ?? []) near.add(row)
    }
    let best: Match | undefined, second = 0
    for (const row of near) {
      if (samePerson({ ...p, birthYear: year }, row) !== 'same') continue
      const score = 1 + (patronymic && patronymic === foldText(row.patronymic) ? 1 : 0) + (year && year === row.birthYear ? 2 : 0)
      if (!best || score > best.score) { second = best?.score ?? 0; best = { row, score } }
      else second = Math.max(second, score)
    }
    // Two equally good cards, or a card two people in the file would both take: leave it to the family, or to a person.
    if (!best || second === best.score) continue
    found.set(p.xref, best)
    taken.set(best.row.id, (taken.get(best.row.id) ?? 0) + 1)
  }
  for (const [xref, m] of found) if ((taken.get(m.row.id) ?? 0) > 1) found.delete(xref)
}

/** Who is what to whom: `p` a parent, `c` a child, `s` a spouse. */
type Kin = Map<string, [string, string][]>
function kinOf(parents: [string, string][], couples: [string, string][]): Kin {
  const out: Kin = new Map()
  const add = (id: string, role: string, other: string) => { const own = out.get(id); if (own) own.push([role, other]); else out.set(id, [[role, other]]) }
  for (const [parent, child] of parents) { add(parent, 'c', child); add(child, 'p', parent) }
  for (const [a, b] of couples) { add(a, 's', b); add(b, 's', a) }
  return out
}

type Told = Pick<Row, 'givenName' | 'patronymic' | 'surname' | 'maidenName' | 'sex' | 'birthDate' | 'birthPlace' | 'deathDate' | 'deathPlace'>
const FIELDS = ['patronymic', 'surname', 'maidenName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace'] as const
const said = (p: Told, k: (typeof FIELDS)[number]) => (k === 'birthDate' || k === 'deathDate' ? JSON.stringify(parseStored(p[k]) ?? foldText(p[k])) : foldText(p[k]))

/** What the file says of a person, the card says too: the same record, which the card may have added to since. */
const fits = (p: ImportedPerson, row: Row) => foldText(p.givenName) === foldText(row.givenName) && (p.sex === 'U' || row.sex === 'U' || p.sex === row.sex)
  && FIELDS.every((k) => !p[k] || said(p, k) === said(row, k))

/**
 * The people a name did not settle. Two records are one when both have the same data and the same people around them, two
 * steps out, and nobody else does; or when they fit each other, stand in the same place beside someone already matched and
 * no other card does. A person with no relatives is never matched this way.
 */
function byFamily(g: Imported, rows: Row[], found: Map<string, Match>) {
  const inFile = new Set(g.persons.map((p) => p.xref))
  const theirs = kinOf(
    g.families.flatMap((f) => f.children.flatMap((c) => [f.husb, f.wife].filter((x): x is string => !!x && inFile.has(x) && inFile.has(c.xref)).map((x): [string, string] => [x, c.xref]))),
    g.families.flatMap((f) => (f.husb && f.wife && inFile.has(f.husb) && inFile.has(f.wife) ? [[f.husb, f.wife] as [string, string]] : [])),
  )
  const db = getDb()
  const ours = kinOf(db.select().from(schema.parentChild).all().map((l) => [l.parentId, l.childId]), db.select().from(schema.unions).all().map((u) => [u.aId, u.bId]))
  const claimed = new Set([...found.values()].map((m) => m.row.id))
  const claim = (pairs: [string, Row][]) => {
    const count = new Map<string, number>()
    for (const [, row] of pairs) count.set(row.id, (count.get(row.id) ?? 0) + 1)
    let made = 0
    for (const [xref, row] of pairs) if (count.get(row.id) === 1) { found.set(xref, { row, score: 1 }); claimed.add(row.id); made++ }
    return made
  }

  // The same data with the same family around it, said by one number for both sides.
  const numbers = new Map<string, number>()
  const number = (text: string) => numbers.get(text) ?? numbers.set(text, numbers.size).size - 1
  const shape = <T extends Told>(list: T[], id: (x: T) => string, kin: Kin) => {
    let mine = new Map(list.map((x) => [id(x), number(JSON.stringify([foldText(x.givenName), x.sex, ...FIELDS.map((k) => said(x, k))]))]))
    for (let step = 0; step < 2; step++) {
      const next = new Map<string, number>()
      for (const [who, own] of mine) next.set(who, number(`${own}|${(kin.get(who) ?? []).map(([role, other]) => role + mine.get(other)).sort().join()}`))
      mine = next
    }
    return mine
  }
  const fileShape = shape(g.persons, (p) => p.xref, theirs), cardShape = shape(rows, (r) => r.id, ours)
  const only = <T>(list: T[], key: (x: T) => number) => new Map([...Map.groupBy(list, key)].flatMap(([k, same]) => (same.length === 1 ? [[k, same[0]] as [number, T]] : [])))
  const cardOf = only(rows.filter((r) => !claimed.has(r.id)), (r) => cardShape.get(r.id)!)
  const personOf = only(g.persons.filter((p) => !found.has(p.xref)), (p) => fileShape.get(p.xref)!)
  claim([...personOf].flatMap(([k, p]) => {
    const row = cardOf.get(k)
    return row && theirs.has(p.xref) ? [[p.xref, row] as [string, Row]] : []
  }))

  // Then outwards from those already matched, for cards that have changed since.
  const byId = new Map(rows.map((r) => [r.id, r]))
  for (let made = 1; made;) {
    made = claim(g.persons.flatMap((p) => {
      if (found.has(p.xref)) return []
      const near = new Set<Row>()
      for (const [role, relative] of theirs.get(p.xref) ?? []) {
        const anchor = found.get(relative)?.row.id
        // Seen from the anchor, the role turns round.
        for (const [back, other] of (anchor && ours.get(anchor)) || []) {
          const row = back === (role === 'p' ? 'c' : role === 'c' ? 'p' : 's') ? byId.get(other) : undefined
          if (row && !claimed.has(row.id) && fits(p, row)) near.add(row)
        }
      }
      return near.size === 1 ? [[p.xref, [...near][0]] as [string, Row]] : []
    }))
  }
}

/** The card with no name that already is the parent of all these children: a family with no parent in the file reads again onto it. */
export function standIn(children: string[]) {
  const db = getDb()
  const unnamed = new Set(db.select({ id: schema.persons.id }).from(schema.persons).where(and(eq(schema.persons.givenName, '?'), eq(schema.persons.surname, ''))).all().map((p) => p.id))
  if (!unnamed.size) return undefined
  const parents = children.map((id) => new Set(db.select({ id: schema.parentChild.parentId }).from(schema.parentChild).where(eq(schema.parentChild.childId, id)).all().map((l) => l.id)))
  return [...(parents[0] ?? [])].find((id) => unnamed.has(id) && parents.every((own) => own.has(id)))
}

export function matchReport(g: Imported, found: ReturnType<typeof matchPeople>) {
  const existing = getDb().select().from(schema.parentChild).all()
  const have = new Set(existing.map((l) => `${l.parentId}>${l.childId}`))
  const marriages = new Set(getDb().select().from(schema.unions).all().flatMap((u) => [`${u.aId}+${u.bId}`, `${u.bId}+${u.aId}`]))
  const id = (xref?: string) => (xref ? found.get(xref)?.row.id ?? null : null)
  let links = 0, already = 0
  for (const f of g.families) {
    const parents = [f.husb, f.wife].filter(Boolean) as string[]
    for (const ch of f.children) for (const p of parents) {
      const a = id(p), b = id(ch.xref)
      if (a && b && have.has(`${a}>${b}`)) already++
      else links++
    }
    const a = id(f.husb), b = id(f.wife)
    if (f.husb && f.wife) { if (a && b && marriages.has(`${a}+${b}`)) already++; else links++ }
  }
  const byXref = new Map(g.persons.map((p) => [p.xref, p]))
  return {
    inArchive: getDb().select().from(schema.persons).all().length,
    matched: found.size,
    added: g.persons.length - found.size + standInFamilies(g).filter((f) => !standIn(f.children.flatMap((c) => found.get(c.xref)?.row.id ?? []))).length,
    newLinks: links,
    knownLinks: already,
    pairs: [...found].slice(0, 300).map(([xref, m]) => {
      const p = byXref.get(xref)!
      return { xref, file: [p.givenName, p.patronymic, p.surname].filter(Boolean).join(' '), fileYear: yearOf(p.birthDate), card: personName(m.row as never), cardYear: m.row.birthYear, cardId: m.row.id }
    }),
  }
}

/** Clears the tree for a file that replaces it. Photos and accounts stay; only what pointed at the old cards goes, through the changes so an undo brings it back. */
export function accountsLetGo(c: Changes) {
  const db = getDb()
  for (const u of db.select().from(schema.user).all()) if (u.personId) c.update('user', u.id, { personId: null })
  for (const i of db.select().from(schema.invites).all()) if (i.personId) c.update('invites', i.id, { personId: null })
  for (const v of db.select().from(schema.views).all()) if (v.focusId) c.update('views', v.id, { focusId: null, pins: '{}', collapsed: '[]' })
}
