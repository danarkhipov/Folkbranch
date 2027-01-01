// What a family's dates add up to: what is coming up, a life in order, the family in numbers. Dates are free text here,
// so only one written down to the day can come round again.
import { realDay } from './date-valid'
import { parseStored } from './dates-format'
import { isLiving } from './life'
import { storedDatesIn } from './search/dates'
import { personName, yearOf, type Graph, type Person } from './types'

export type DayKind = 'birthday' | 'birth-memory' | 'death-memory' | 'wedding' | 'wedding-memory'
export interface ComingDay { kind: DayKind; personIds: string[]; month: number; day: number; daysAway: number; years: number }

const DAY = 86_400_000
const shown = (p: Person) => !p.hidden
/**
 * The day a date names when it is known to the day, and nothing else: not "about", "before" or "after", not one of two,
 * not a span, not a day no calendar has. Only such a day comes round again every year.
 */
export function exactDay(text: string): { year: number; month: number; day: number } | null {
  const s = (text ?? '').trim().replace(/\s*(?:года|г)?\.?$/, '')
  const stored = parseStored(s)
  if (stored) return !stored.q && stored.d ? { year: stored.y, month: stored.m!, day: stored.d } : null
  // Written in words: the date must be the whole text.
  const [d, ...more] = storedDatesIn(s)
  return d && !more.length && d.month && d.day && d.start === 0 && d.end === s.length && realDay(d.year, d.month, d.day) ? { year: d.year, month: d.month, day: d.day } : null
}

/** Count birthdays when both dates are precise. Keep the year estimate for partial dates. */
export function ageAt(birth: string, at: string | Date, years: number) {
  const start = exactDay(birth)
  if (!start) return years
  const end = typeof at === 'string' ? exactDay(at) : { month: at.getMonth() + 1, day: at.getDate() }
  return end && (end.month < start.month || (end.month === start.month && end.day < start.day)) ? years - 1 : years
}

// The same text is read by the coming days, the calendar file and the overview: read it once (the reading builds patterns).
const fullDates = new Map<string, { year: number; month: number; day: number } | null>()
const fullDate = (text: string) => {
  if (fullDates.has(text)) return fullDates.get(text)!
  const out = exactDay(text)
  if (fullDates.size > 20_000) fullDates.clear()
  fullDates.set(text, out)
  return out
}

function next(date: { year: number; month: number; day: number }, today: Date) {
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  let year = today.getFullYear()
  let at = Date.UTC(year, date.month - 1, date.day)
  if (at < start) { year += 1; at = Date.UTC(year, date.month - 1, date.day) }
  return { daysAway: Math.round((at - start) / DAY), years: year - date.year }
}

/** The days to remember in the coming weeks, soonest first. Round years are for the reader to notice in the text. */
export function comingDays(graph: Graph, today = new Date(), within = 60): ComingDay[] {
  const out: ComingDay[] = []
  const add = (kind: DayKind, personIds: string[], text: string) => {
    const date = fullDate(text)
    if (!date) return
    const { daysAway, years } = next(date, today)
    if (daysAway <= within && years > 0) out.push({ kind, personIds, month: date.month, day: date.day, daysAway, years })
  }
  const byId = new Map(graph.persons.map((p) => [p.id, p]))
  for (const p of graph.persons.filter(shown)) {
    add(isLiving(p) ? 'birthday' : 'birth-memory', [p.id], p.birthDate)
    if (!isLiving(p)) add('death-memory', [p.id], p.deathDate)
  }
  for (const u of graph.unions) {
    const a = byId.get(u.aId), b = byId.get(u.bId)
    if (!a || !b || !shown(a) || !shown(b) || u.endDate) continue
    add(isLiving(a) && isLiving(b) ? 'wedding' : 'wedding-memory', [a.id, b.id], u.startDate)
  }
  return out.sort((x, y) => x.daysAway - y.daysAway)
}

export type LifeKind = 'birth' | 'death' | 'union' | 'child' | 'fact'
/** `place` is where it happened as written, '' when nobody wrote it, null when the event has no place of its own (a child's birth). */
export interface LifeEvent { factIndex?: number; kind: LifeKind; date: string; year: number; age: number | null; title: string; note: string; otherId: string | null; place: string | null }

/** One life in order, from what the card and the family already say. Nothing here is stored or guessed. */
export function lifeEvents(person: Person, graph: Graph): LifeEvent[] {
  const byId = new Map(graph.persons.map((p) => [p.id, p]))
  const born = yearOf(person.birthDate)
  const events: LifeEvent[] = []
  const add = (kind: LifeKind, date: string, title: string, note = '', otherId: string | null = null, place: string | null = null, factIndex?: number) => {
    const year = yearOf(date)
    if (year === null) return
    const age = born !== null && year >= born && kind !== 'birth' ? ageAt(person.birthDate, date, year - born) : null
    events.push({ ...(factIndex === undefined ? {} : { factIndex }), kind, date, year, age: age !== null && age >= 0 ? age : null, title, note, otherId, place })
  }
  add('birth', person.birthDate, 'Birth', '', null, person.birthPlace)
  for (const u of graph.unions) {
    if (u.aId !== person.id && u.bId !== person.id) continue
    const other = byId.get(u.aId === person.id ? u.bId : u.aId)
    if (other && shown(other)) add('union', u.startDate, u.kind === 'civil' ? 'Partnership' : 'Marriage', personName(other), other.id, u.place)
  }
  for (const l of graph.parentChild) {
    if (l.parentId !== person.id) continue
    const child = byId.get(l.childId)
    if (child && shown(child)) add('child', child.birthDate, 'Birth of a child', personName(child), child.id)
  }
  person.facts.forEach((f, i) => add('fact', f.date, f.kind, f.note, null, f.place, i))
  add('death', person.deathDate, 'Death', '', null, person.deathPlace)
  const order: Record<LifeKind, number> = { birth: 0, union: 1, child: 1, fact: 1, death: 2 }
  return events.sort((a, b) => a.year - b.year || order[a.kind] - order[b.kind])
}

/** What a fact says when no year is written on it: part of the story still, but it cannot be put in order. */
export interface UndatedEvent { title: string; note: string; place: string }

/** The facts of a life with no year at all. `lifeEvents` leaves them out, as they cannot be placed in time. */
export const undatedEvents = (person: Person): UndatedEvent[] => person.facts
  .filter((f) => (f.kind || f.place) && yearOf(f.date) === null)
  .map((f) => ({ title: f.kind, note: f.note, place: f.place }))

export interface FamilyNumbers {
  people: number; living: number; generations: number
  surnames: [string, number][]; places: [string, number][]
  oldest: { id: string; age: number } | null
  earliest: { id: string; year: number } | null
}

const top = (names: string[], count = 5): [string, number][] => {
  const seen = new Map<string, number>()
  for (const n of names) if (n.trim()) seen.set(n.trim(), (seen.get(n.trim()) ?? 0) + 1)
  return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, count)
}

export function familyNumbers(graph: Graph): FamilyNumbers {
  const known = graph.persons.filter(shown)
  const parents = new Map<string, string[]>()
  for (const l of graph.parentChild) parents.set(l.childId, [...(parents.get(l.childId) ?? []), l.parentId])
  const depth = new Map<string, number>()
  const down = (id: string, path: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!
    if (path.has(id)) return 0
    path.add(id)
    const d = 1 + Math.max(0, ...(parents.get(id) ?? []).map((p) => down(p, path)))
    path.delete(id)
    depth.set(id, d)
    return d
  }
  let oldest: FamilyNumbers['oldest'] = null
  let earliest: FamilyNumbers['earliest'] = null
  for (const p of known) {
    if (p.birthYear !== null && (!earliest || p.birthYear < earliest.year)) earliest = { id: p.id, year: p.birthYear }
    if (p.birthYear !== null && p.deathYear !== null && (!oldest || p.deathYear - p.birthYear > oldest.age)) {
      const age = ageAt(p.birthDate, p.deathDate, p.deathYear - p.birthYear)
      if (age >= 0 && (!oldest || age > oldest.age)) oldest = { id: p.id, age }
    }
  }
  return {
    people: graph.persons.length,
    living: graph.persons.filter(isLiving).length,
    generations: Math.max(0, ...graph.persons.map((p) => down(p.id, new Set()))),
    surnames: top(known.flatMap((p) => [p.surname, p.maidenName])),
    places: top(known.flatMap((p) => [p.birthPlace, p.deathPlace])),
    oldest,
    earliest,
  }
}

const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * The family's days as a calendar file: each comes round every year. Built from what this person already sees, so a
 * phone's calendar learns nothing the app would not show, and no link to the archive is left behind.
 */
export function familyCalendar(graph: Graph, t: (key: string) => string, stamp = new Date()): string {
  const byId = new Map(graph.persons.map((p) => [p.id, p]))
  const name = (p: Person) => personName(p) || t('Untitled')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Folkbranch//Family days//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(t('Family days'))}`]
  const now = `${stamp.getUTCFullYear()}${pad(stamp.getUTCMonth() + 1)}${pad(stamp.getUTCDate())}T000000Z`
  const add = (uid: string, title: string, text: string) => {
    const date = fullDate(text)
    if (!date) return
    const day = `${date.year}${pad(date.month)}${pad(date.day)}`
    lines.push('BEGIN:VEVENT', `UID:${uid}@folkbranch`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${day}`, 'RRULE:FREQ=YEARLY', `SUMMARY:${icsText(title)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT')
  }
  for (const p of graph.persons.filter(shown)) {
    add(`b-${p.id}`, `${t(isLiving(p) ? 'Birthday' : 'Years since birth')}: ${name(p)}`, p.birthDate)
    if (!isLiving(p)) add(`d-${p.id}`, `${t('Day of remembrance')}: ${name(p)}`, p.deathDate)
  }
  for (const u of graph.unions) {
    const a = byId.get(u.aId), b = byId.get(u.bId)
    if (a && b && shown(a) && shown(b) && !u.endDate) add(`w-${u.id}`, `${t('Wedding anniversary')}: ${name(a)} ${t('and')} ${name(b)}`, u.startDate)
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}
