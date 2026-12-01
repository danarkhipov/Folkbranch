// Checks the demo family's tables for impossible or inconsistent facts. Pure: no I/O, no app imports.
// Dates are compared as spans of fractional years, so a year-only date only ever gives a warning, never a false error.
import type { DemoFamilyData, FactKind, Lang, PersonRow, PlaceRow, UnionRow } from './demo-family-types'

export type Severity = 'error' | 'warn'
export type Problem = { rule: string; severity: Severity; lang?: Lang; keys: string[]; message: string }
export type CheckOptions = { now?: number }
export type Summary = { errors: number; warnings: number; byRule: Record<string, { errors: number; warnings: number }> }

/** A date as a stretch of years: lo..hi. precise = a month is given; approx = marked '~'. */
export type Span = { lo: number; hi: number; precise: boolean; approx: boolean }
type Range = [lo: number, hi: number]

export const LANGS: Lang[] = ['en', 'ru']
export const FACT_KINDS: FactKind[] = ['Профессия', 'Образование', 'Место жительства', 'Воинская служба']
/** The calendar year a living person is aged by, unless the caller gives `now`. */
export const DEFAULT_NOW = 2026

const DATE = /^(~)?(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/
const ENGLISH_TOP = ['United States', 'United Kingdom']
const FEMALE_END = /(ова|ева|ина|ская|ая)$/
const MALE_END = /(ов|ев|ин|ский|ой)$/

// Common male given names with their patronymics (male, female). A father's given name gives the child's patronymic.
const PATRONYMIC_PAIRS: Array<[given: string, male: string, female: string]> = [
  ['Александр', 'Александрович', 'Александровна'], ['Алексей', 'Алексеевич', 'Алексеевна'], ['Анатолий', 'Анатольевич', 'Анатольевна'],
  ['Андрей', 'Андреевич', 'Андреевна'], ['Аркадий', 'Аркадьевич', 'Аркадьевна'], ['Арсений', 'Арсеньевич', 'Арсеньевна'],
  ['Артём', 'Артемович', 'Артемовна'], ['Борис', 'Борисович', 'Борисовна'], ['Вадим', 'Вадимович', 'Вадимовна'],
  ['Валентин', 'Валентинович', 'Валентиновна'], ['Валерий', 'Валерьевич', 'Валерьевна'], ['Василий', 'Васильевич', 'Васильевна'],
  ['Виктор', 'Викторович', 'Викторовна'], ['Виталий', 'Витальевич', 'Витальевна'], ['Владимир', 'Владимирович', 'Владимировна'],
  ['Владислав', 'Владиславович', 'Владиславовна'], ['Всеволод', 'Всеволодович', 'Всеволодовна'], ['Вячеслав', 'Вячеславович', 'Вячеславовна'],
  ['Геннадий', 'Геннадьевич', 'Геннадьевна'], ['Георгий', 'Георгиевич', 'Георгиевна'], ['Глеб', 'Глебович', 'Глебовна'],
  ['Гавриил', 'Гаврилович', 'Гавриловна'], ['Григорий', 'Григорьевич', 'Григорьевна'], ['Даниил', 'Даниилович', 'Данииловна'], ['Данила', 'Данилович', 'Даниловна'],
  ['Денис', 'Денисович', 'Денисовна'], ['Дмитрий', 'Дмитриевич', 'Дмитриевна'], ['Ефим', 'Ефимович', 'Ефимовна'],
  ['Евгений', 'Евгеньевич', 'Евгеньевна'], ['Егор', 'Егорович', 'Егоровна'], ['Иван', 'Иванович', 'Ивановна'],
  ['Игорь', 'Игоревич', 'Игоревна'], ['Илья', 'Ильич', 'Ильинична'], ['Кирилл', 'Кириллович', 'Кирилловна'],
  ['Константин', 'Константинович', 'Константиновна'], ['Лев', 'Львович', 'Львовна'], ['Леонид', 'Леонидович', 'Леонидовна'],
  ['Лука', 'Лукич', 'Лукинична'], ['Матвей', 'Матвеевич', 'Матвеевна'], ['Максим', 'Максимович', 'Максимовна'],
  ['Михаил', 'Михайлович', 'Михайловна'], ['Митрофан', 'Митрофанович', 'Митрофановна'], ['Никита', 'Никитич', 'Никитична'],
  ['Николай', 'Николаевич', 'Николаевна'], ['Наум', 'Наумович', 'Наумовна'], ['Олег', 'Олегович', 'Олеговна'],
  ['Осип', 'Осипович', 'Осиповна'], ['Павел', 'Павлович', 'Павловна'], ['Пётр', 'Петрович', 'Петровна'],
  ['Прохор', 'Прохорович', 'Прохоровна'], ['Роман', 'Романович', 'Романовна'], ['Руслан', 'Русланович', 'Руслановна'],
  ['Савелий', 'Савельевич', 'Савельевна'], ['Семён', 'Семёнович', 'Семёновна'], ['Сергей', 'Сергеевич', 'Сергеевна'],
  ['Станислав', 'Станиславович', 'Станиславовна'], ['Степан', 'Степанович', 'Степановна'], ['Святослав', 'Святославович', 'Святославовна'],
  ['Тарас', 'Тарасович', 'Тарасовна'], ['Тимофей', 'Тимофеевич', 'Тимофеевна'], ['Тихон', 'Тихонович', 'Тихоновна'],
  ['Фёдор', 'Фёдорович', 'Фёдоровна'], ['Филипп', 'Филиппович', 'Филипповна'], ['Юрий', 'Юрьевич', 'Юрьевна'],
  ['Яков', 'Яковлевич', 'Яковлевна'], ['Ярослав', 'Ярославович', 'Ярославовна'],
  // Names of foreign origin, common in Russian families of the last century.
  ['Дональд', 'Дональдович', 'Дональдовна'], ['Роберт', 'Робертович', 'Робертовна'], ['Рональд', 'Рональдович', 'Рональдовна'],
  ['Генрих', 'Генрихович', 'Генриховна'], ['Густав', 'Густавович', 'Густавовна'], ['Вильгельм', 'Вильгельмович', 'Вильгельмовна'],
  ['Казимир', 'Казимирович', 'Казимировна'], ['Фома', 'Фомич', 'Фоминична'], ['Лазарь', 'Лазаревич', 'Лазаревна'],
  ['Альберт', 'Альбертович', 'Альбертовна'], ['Эдуард', 'Эдуардович', 'Эдуардовна'], ['Карл', 'Карлович', 'Карловна'],
  ['Оскар', 'Оскарович', 'Оскаровна'], ['Теодор', 'Теодорович', 'Теодоровна'], ['Иосиф', 'Иосифович', 'Иосифовна'],
  ['Людвиг', 'Людвигович', 'Людвиговна'],
]
/** A male given name's patronymic: the male and the female form. */
export const PATRONYMICS: ReadonlyMap<string, { m: string; f: string }> = new Map<string, { m: string; f: string }>(
  PATRONYMIC_PAIRS.map(([given, m, f]): [string, { m: string; f: string }] => [given, { m, f }]),
)

/** Reads a date text as a stretch of years; null when it is empty or not a date. */
export function span(text: string): Span | null {
  const m = DATE.exec(text)
  if (!m) return null
  const month = m[3] === undefined ? 0 : Number(m[3])
  const day = m[4] === undefined ? 0 : Number(m[4])
  if (m[3] !== undefined && (month < 1 || month > 12)) return null
  if (m[4] !== undefined && (day < 1 || day > 31)) return null
  const lo = Number(m[2]) + (month ? (month - 1) / 12 : 0) + (day ? (day - 1) / 365 : 0)
  const width = day ? 1 / 365 : month ? 1 / 12 : 1
  return { lo, hi: lo + width, precise: month > 0, approx: m[1] === '~' }
}

/** The years between an event and an origin (age when the origin is a birth). */
function between(event: Span, origin: Span): Range {
  return [event.lo - origin.hi, event.hi - origin.lo]
}

/** 'error' when the whole range falls outside the limit, 'warn' when only part of it does or the date is approximate. */
function judge(range: Range, limit: Range, approx: boolean): Severity | null {
  const [a, b] = range
  if (b < limit[0] || a > limit[1]) return approx ? 'warn' : 'error'
  if (a < limit[0] || b > limit[1]) return 'warn'
  return null
}

function fmt([a, b]: Range): string {
  const x = Math.round(a)
  const y = Math.round(b)
  return x === y ? String(x) : `${x}–${y}`
}

function limitText([a, b]: Range): string {
  if (a === -Infinity) return `${b} or less`
  if (b === Infinity) return `${a} or more`
  return `${a}–${b}`
}

const make = (rule: string, severity: Severity, keys: string[], message: string, lang?: Lang): Problem =>
  lang ? { rule, severity, lang, keys, message } : { rule, severity, keys, message }

type Ctx = {
  data: DemoFamilyData
  now: number
  people: Map<string, PersonRow>
  places: Map<string, PlaceRow>
  placeAt: Map<string, number>
}

type Rule = (c: Ctx) => Problem[]
type LangRule = (c: Ctx, lang: Lang) => Problem[]

function context(data: DemoFamilyData, now: number): Ctx {
  return {
    data,
    now,
    people: new Map<string, PersonRow>(data.people.map((p): [string, PersonRow] => [p.key, p])),
    places: new Map<string, PlaceRow>(data.places.map((p): [string, PlaceRow] => [p.key, p])),
    placeAt: new Map<string, number>(data.places.map((p, i): [string, number] => [p.key, i])),
  }
}

const personBy = (c: Ctx, key: string | undefined): PersonRow | undefined => (key ? c.people.get(key) : undefined)
const birthOf = (p: PersonRow): Span | null => span(p.birth)
/** The end of a life: its death, or the year `now` for someone living. Null when the death is not a date. */
function endOf(c: Ctx, p: PersonRow): Span | null {
  if (p.death === '') return { lo: c.now, hi: c.now + 1, precise: true, approx: false }
  return span(p.death)
}
/** A person and every ancestor through parent links (adopted included). */
function ancestorsOrSelf(c: Ctx, key: string): Set<string> {
  const seen = new Set<string>([key])
  const stack = [key]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === undefined) break
    for (const next of parentKeys(c, cur)) {
      if (seen.has(next)) continue
      seen.add(next)
      stack.push(next)
    }
  }
  return seen
}
/** How far apart two dates are, in years, never negative: the least and the most. */
function apart(x: Span, y: Span): Range {
  const [lo, hi] = between(y, x)
  if (lo >= 0) return [lo, hi]
  if (hi <= 0) return [-hi, -lo]
  return [0, Math.max(-lo, hi)]
}
function fmtMonths([a, b]: Range): string {
  const x = Math.round(a * 12)
  const y = Math.round(b * 12)
  return x === y ? `${x}` : `${x}–${y}`
}
function parentKeys(c: Ctx, key: string): string[] {
  const p = c.people.get(key)
  return p ? [p.father, p.mother].filter((k): k is string => Boolean(k)) : []
}
function isOwnAncestor(c: Ctx, key: string): boolean {
  const seen = new Set<string>()
  const stack = parentKeys(c, key)
  for (;;) {
    const next = stack.pop()
    if (next === undefined) return false
    if (next === key) return true
    if (seen.has(next)) continue
    seen.add(next)
    stack.push(...parentKeys(c, next))
  }
}
function placeLoops(c: Ctx, key: string): boolean {
  const seen = new Set<string>()
  let cur = c.places.get(key)
  while (cur && cur.parent !== '') {
    if (seen.has(cur.key)) return true
    seen.add(cur.key)
    cur = c.places.get(cur.parent)
  }
  return false
}
/** Every marriage of a person with a known spouse. */
function marriages(c: Ctx, p: PersonRow): Array<{ u: UnionRow; spouse: PersonRow }> {
  return c.data.unions.flatMap((u) => {
    if (u.kind !== 'marriage' || (u.a !== p.key && u.b !== p.key)) return []
    const spouse = personBy(c, u.a === p.key ? u.b : u.a)
    return spouse ? [{ u, spouse }] : []
  })
}
/**
 * The marriage current at the person's last-known time: one without an end date first, else the latest by start date.
 * The union rows are shared by both languages, so the choice is the same for English and Russian.
 */
function currentMarriage(c: Ctx, p: PersonRow): { u: UnionRow; spouse: PersonRow } | undefined {
  const start = (u: UnionRow): number => {
    const s = span(u.date)
    return s ? s.lo : -Infinity
  }
  const ranked = [...marriages(c, p)].sort((x, y) => {
    const openX = x.u.endDate === '' ? 0 : 1
    const openY = y.u.endDate === '' ? 0 : 1
    if (openX !== openY) return openX - openY
    const sx = start(x.u)
    const sy = start(y.u)
    return sx === sy ? 0 : sx > sy ? -1 : 1
  })
  return ranked[0]
}
/** The husband (or wife) current at the person's last-known time, if there is one with a known person. */
function marriedTo(c: Ctx, p: PersonRow): PersonRow | undefined {
  return currentMarriage(c, p)?.spouse
}
/** Other spouses of a person: a former husband's surname is accepted for a woman only as a warning. */
function formerSpouses(c: Ctx, p: PersonRow, current: PersonRow): PersonRow[] {
  return marriages(c, p).map((m) => m.spouse).filter((s) => s.key !== current.key)
}
function datedFacts(c: Ctx, kind: FactKind): Array<{ f: DemoFamilyData['facts'][number]; s: Span }> {
  return c.data.facts.flatMap((f) => {
    const s = span(f.date)
    return f.kind === kind && s ? [{ f, s }] : []
  })
}

/** Russian feminine of a surname: Sokolov -> Sokolova, Belov -> Belova, Sokolovsky -> Sokolovskaya; invariant surnames stay. */
export function feminine(surname: string): string {
  if (surname.endsWith('ский')) return `${surname.slice(0, -4)}ская`
  if (surname.endsWith('ой')) return `${surname.slice(0, -2)}ая`
  if (/(ов|ев|ин)$/.test(surname)) return `${surname}а`
  return surname
}

// ---- Keys and the shape of the tables ---------------------------------------------------------

const keyUnique: Rule = (c) => {
  const out: Problem[] = []
  for (const keys of [c.data.people.map((p) => p.key), c.data.places.map((p) => p.key)]) {
    const seen = new Set<string>()
    for (const key of keys) {
      if (seen.has(key)) out.push(make('key-unique', 'error', [key], `key ${key} is used by more than one row`))
      seen.add(key)
    }
  }
  return out
}

const unknownKeys: Rule = (c) => {
  const out: Problem[] = []
  const person = (keys: string[], key: string | undefined) => {
    if (key && !c.people.has(key)) out.push(make('unknown-keys', 'error', keys, `${keys[0]} refers to person ${key}, which does not exist`))
  }
  const place = (keys: string[], key: string) => {
    if (key && !c.places.has(key)) out.push(make('unknown-keys', 'error', keys, `${keys[0]} refers to place ${key}, which does not exist`))
  }
  if (!c.people.has(c.data.root)) out.push(make('unknown-keys', 'error', [c.data.root], `root ${c.data.root} is not a person`))
  for (const p of c.data.people) {
    person([p.key, p.father ?? ''], p.father)
    person([p.key, p.mother ?? ''], p.mother)
    place([p.key, p.birthPlace], p.birthPlace)
    place([p.key, p.deathPlace], p.deathPlace)
  }
  for (const u of c.data.unions) {
    person([u.a, u.b], u.a)
    person([u.a, u.b], u.b)
    place([u.a, u.b, u.place], u.place)
  }
  for (const f of c.data.facts) person([f.person], f.person)
  for (const photo of c.data.photos ?? []) {
    for (const key of photo.people) person([photo.id, key], key)
    place([photo.id, photo.place], photo.place)
  }
  return out
}

const dates: Rule = (c) => {
  const out: Problem[] = []
  const check = (keys: string[], what: string, text: string) => {
    if (text !== '' && span(text) === null) out.push(make('date-format', 'error', keys, `${what} "${text}" is not YYYY, YYYY-MM or YYYY-MM-DD`))
  }
  for (const p of c.data.people) {
    check([p.key], 'birth date of ' + p.key, p.birth)
    check([p.key], 'death date of ' + p.key, p.death)
  }
  for (const u of c.data.unions) {
    check([u.a, u.b], 'marriage date', u.date)
    check([u.a, u.b], 'end date', u.endDate)
  }
  for (const f of c.data.facts) check([f.person], `${f.kind} date of ${f.person}`, f.date)
  for (const photo of c.data.photos ?? []) check([photo.id], `year of photo ${photo.id}`, photo.year)
  return out
}

const factKind: Rule = (c) =>
  c.data.facts
    .filter((f) => !FACT_KINDS.includes(f.kind))
    .map((f) => make('fact-kind', 'error', [f.person], `fact kind "${f.kind}" of ${f.person} is not one of ${FACT_KINDS.join(', ')}`))

const factPlace: Rule = (c) =>
  c.data.facts
    .filter((f) => f.place !== '' && !c.places.has(f.place))
    .map((f) => make('fact-place-exists', 'error', [f.person, f.place], `${f.kind} ${f.date} of ${f.person} is at place ${f.place}, which is not a place row`))

// ---- Places ------------------------------------------------------------------------------------

const placeParent: Rule = (c) => {
  const out: Problem[] = []
  c.data.places.forEach((p, i) => {
    if (p.parent === '') return
    const at = c.placeAt.get(p.parent)
    if (at === undefined) out.push(make('place-parent', 'error', [p.key, p.parent], `place ${p.key} has parent ${p.parent}, which does not exist`))
    else if (at >= i) out.push(make('place-parent', 'error', [p.key, p.parent], `place ${p.key} is listed before its parent ${p.parent}`))
    if (placeLoops(c, p.key)) out.push(make('place-parent', 'error', [p.key], `place ${p.key} is inside itself`))
  })
  return out
}

/** Structure only: a city sits in a region or straight in a country, a region in a country, a country at the top. */
const placeRegion: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.places) {
    if (p.parent === '') {
      if (p.kind !== 'country') out.push(make('place-region', 'error', [p.key], `${p.key} has no parent and is not a country`))
      continue
    }
    if (p.kind === 'country') {
      out.push(make('place-region', 'error', [p.key], `country ${p.key} has a parent ${p.parent}`))
      continue
    }
    const parent = c.places.get(p.parent)
    if (!parent) continue
    if (p.kind === 'region' && parent.kind !== 'country') out.push(make('place-region', 'error', [p.key, parent.key], `region ${p.key} sits in ${parent.key}, which is not a country`))
    if (p.kind === 'city' && parent.kind === 'city') out.push(make('place-region', 'error', [p.key, parent.key], `city ${p.key} sits in city ${parent.key}`))
    if (p.kind === 'city' && parent.kind === 'country') out.push(make('place-region', 'warn', [p.key, parent.key], `city ${p.key} sits straight in country ${parent.key}: no region between`))
  }
  return out
}

const topCountryName: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  return c.data.places
    .filter((p) => p.parent === '' && !ENGLISH_TOP.includes(p.names.en.name))
    .map((p) => make('place-region', 'error', [p.key], `top country ${p.key} reads "${p.names.en.name}" in English, not the United States or United Kingdom`, 'en'))
}

// ---- Links between people ----------------------------------------------------------------------

const parents: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const father = personBy(c, p.father)
    const mother = personBy(c, p.mother)
    if (father && father.sex !== 'M') out.push(make('parents', 'error', [p.key, father.key], `father ${father.key} of ${p.key} is not male`))
    if (mother && mother.sex !== 'F') out.push(make('parents', 'error', [p.key, mother.key], `mother ${mother.key} of ${p.key} is not female`))
    if (p.father && p.father === p.mother) out.push(make('parents', 'error', [p.key, p.father], `${p.key} has the same person as father and mother`))
    if (Boolean(p.father) !== Boolean(p.mother)) out.push(make('parents', 'warn', [p.key], `${p.key} has only one parent in the data`))
    if (isOwnAncestor(c, p.key)) out.push(make('parents', 'error', [p.key], `${p.key} is their own ancestor`))
  }
  return out
}

const reachable: Rule = (c) => {
  const root = c.data.root
  if (!c.people.has(root)) return []
  const near = new Map<string, Set<string>>()
  const link = (a: string, b: string) => {
    if (!c.people.has(a) || !c.people.has(b)) return
    near.set(a, (near.get(a) ?? new Set<string>()).add(b))
    near.set(b, (near.get(b) ?? new Set<string>()).add(a))
  }
  for (const p of c.data.people) {
    if (p.father) link(p.key, p.father)
    if (p.mother) link(p.key, p.mother)
  }
  for (const u of c.data.unions) link(u.a, u.b)
  const seen = new Set<string>([root])
  const queue = [root]
  for (let i = 0; i < queue.length; i++) {
    for (const next of near.get(queue[i]) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return c.data.people
    .filter((p) => !seen.has(p.key))
    .map((p) => make('reachable', 'error', [p.key, root], `${p.key} is not connected to the root ${root}`))
}

// ---- Dates of life -----------------------------------------------------------------------------

const parentAge: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const b = birthOf(child)
    // An adopted child is exempt from the birth-age rule: the parents' ages at a birth say nothing about adoption.
    if (!b || child.parentKind === 'adopted') continue
    const checks: Array<[key: string | undefined, label: string, limit: Range]> = [
      [child.father, 'father', [16, 55]],
      [child.mother, 'mother', [16, 45]],
    ]
    for (const [key, label, limit] of checks) {
      const parent = personBy(c, key)
      const pb = parent ? birthOf(parent) : null
      if (!parent || !pb) continue
      const range = between(b, pb)
      const sev = judge(range, limit, b.approx || pb.approx)
      if (sev) out.push(make('parent-age', sev, [child.key, parent.key], `${label} ${parent.key} (born ${parent.birth}) would be ${fmt(range)} years old at the birth of ${child.key} (${child.birth}); limit ${limitText(limit)}`))
    }
  }
  return out
}

const fatherDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const father = personBy(c, child.father)
    const b = birthOf(child)
    const d = father && father.death !== '' ? span(father.death) : null
    // Exempt for an adopted child: a father's death says nothing about the birth of an adopted child.
    if (!father || !b || !d || child.parentKind === 'adopted') continue
    // The child's birth minus the father's death: more than 9 months after it is a breach.
    const gap = between(b, d)
    // Years are spans already: at year precision only an impossible gap at any month is an error (a death 2+ years before the birth year), the rest is a warning.
    const sev = judge(gap, [-Infinity, 0.75], b.approx || d.approx)
    if (sev) out.push(make('father-death', sev, [child.key, father.key], `${child.key} is born ${child.birth}, more than 9 months after father ${father.key} died ${father.death}`))
  }
  return out
}

/** A birth must not come after the mother's death: a later year is an error; the same year is a warning at year precision. */
function bornAfter(b: Span, d: Span): Severity | null {
  if (b.precise && d.precise) return judge(between(b, d), [-Infinity, 0], b.approx || d.approx)
  const by = Math.floor(b.lo)
  const dy = Math.floor(d.lo)
  if (by > dy) return b.approx || d.approx ? 'warn' : 'error'
  return by === dy ? 'warn' : null
}

const motherDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const mother = personBy(c, child.mother)
    const b = birthOf(child)
    const d = mother && mother.death !== '' ? span(mother.death) : null
    // Exempt for an adopted child: the mother's death says nothing about an adoption.
    if (!mother || !b || !d || child.parentKind !== 'birth') continue
    const sev = bornAfter(b, d)
    if (sev) out.push(make('mother-death', sev, [child.key, mother.key], `${child.key} is born ${child.birth}, after mother ${mother.key} died ${mother.death}`))
  }
  return out
}

const deathAfterBirth: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const b = birthOf(p)
    const e = p.death !== '' ? span(p.death) : null
    if (!b || !e) continue
    const sev = judge(between(e, b), [0, Infinity], b.approx || e.approx)
    if (sev) out.push(make('death-after-birth', sev, [p.key], `${p.key} dies ${p.death}, not after the birth ${p.birth}`))
  }
  return out
}

const maxAge: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const b = birthOf(p)
    const e = endOf(c, p)
    if (!b || !e) continue
    const range = between(e, b)
    const sev = judge(range, [-Infinity, 105], b.approx || e.approx)
    if (sev) out.push(make('max-age', sev, [p.key], `${p.key} would reach ${fmt(range)} years (limit 105)`))
  }
  return out
}

// ---- Unions ------------------------------------------------------------------------------------

const unionAge: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    if (!s) continue
    for (const key of [u.a, u.b]) {
      const p = personBy(c, key)
      const pb = p ? birthOf(p) : null
      if (!p || !pb) continue
      const range = between(s, pb)
      const sev = judge(range, [16, Infinity], s.approx || pb.approx)
      if (sev) out.push(make('union-age', sev, [u.a, u.b], `${u.a} and ${u.b} marry ${u.date}: ${p.key} would be ${fmt(range)} years old (min 16)`))
    }
  }
  return out
}

const unionBeforeDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    if (!s) continue
    for (const key of [u.a, u.b]) {
      const p = personBy(c, key)
      const d = p && p.death !== '' ? span(p.death) : null
      if (!p || !d) continue
      const sev = judge(between(s, d), [-Infinity, 0], s.approx || d.approx)
      if (sev) out.push(make('union-before-death', sev, [u.a, u.b], `the union of ${u.a} and ${u.b} (${u.date}) comes after ${p.key} died ${p.death}`))
    }
  }
  return out
}

/** A marriage must not end before it starts. */
const unionEndOrder: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    const e = span(u.endDate)
    if (!s || !e) continue
    const sev = judge(between(e, s), [0, Infinity], s.approx || e.approx)
    if (sev) out.push(make('union-end-order', sev, [u.a, u.b], `the marriage of ${u.a} and ${u.b} ends ${u.endDate}, before it starts ${u.date}`))
  }
  return out
}

/** No marriage may outlast a spouse: an end (divorce or death) after either spouse's death is an error. */
const unionEndDeath: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const e = span(u.endDate)
    if (!e) continue
    for (const key of [u.a, u.b]) {
      const p = personBy(c, key)
      const d = p && p.death !== '' ? span(p.death) : null
      if (!p || !d) continue
      const gap = between(e, d)
      const sev = judge(gap, [-Infinity, 0], e.approx || d.approx)
      if (!sev) continue
      // A marriage ended by a death ends in the year of that death: at year precision, a breach of at most one year is that death, not a fault.
      // Anything longer (an approximate end 2+ years after the death included) is still reported, as a warning if approximate.
      const inDeathYear = gap[1] <= 1 && !(e.precise && d.precise)
      if (u.endKind === 'death' && inDeathYear) continue
      out.push(make('union-end-death', sev, [u.a, u.b], `the marriage of ${u.a} and ${u.b} ends ${u.endDate} (${u.endKind || 'no kind'}), after ${p.key} died ${p.death}`))
    }
  }
  return out
}

const overlapping: Rule = (c) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const marriages = c.data.unions.flatMap((u) => {
      const s = u.kind === 'marriage' && (u.a === p.key || u.b === p.key) ? span(u.date) : null
      const end = u.endDate ? span(u.endDate) : null
      return s && !(u.endDate && !end) ? [{ u, s, end }] : []
    })
    for (let i = 0; i < marriages.length; i++) {
      for (let j = i + 1; j < marriages.length; j++) {
        const x = marriages[i]
        const y = marriages[j]
        const spouse = (u: UnionRow) => (u.a === p.key ? u.b : u.a)
        const keys = [p.key, spouse(x.u), spouse(y.u)]
        if (!x.u.endDate && !y.u.endDate) {
          out.push(make('overlapping-marriages', 'error', keys, `${p.key} has two marriages without an end date (${x.u.date}, ${y.u.date})`))
          continue
        }
        // An open end is infinitely late. Certain overlap: whatever the months, both marriages are on at one moment (an error unless approximate).
        // Possible overlap only: a warning, since a year-only end may still fall before the other start.
        const endX = x.end ?? { lo: Infinity, hi: Infinity, precise: true, approx: false }
        const endY = y.end ?? { lo: Infinity, hi: Infinity, precise: true, approx: false }
        const certain = Math.max(x.s.hi, y.s.hi) < Math.min(endX.lo, endY.lo)
        const possible = Math.max(x.s.lo, y.s.lo) < Math.min(endX.hi, endY.hi)
        const approx = x.s.approx || y.s.approx || endX.approx || endY.approx
        if (certain && !approx) out.push(make('overlapping-marriages', 'error', keys, `${p.key}: the marriages of ${x.u.date} and ${y.u.date} overlap`))
        else if (possible) out.push(make('overlapping-marriages', 'warn', keys, `${p.key}: the marriages of ${x.u.date} and ${y.u.date} may overlap`))
      }
    }
  }
  return out
}

const childAfterMarriage: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const s = span(u.date)
    if (!s) continue
    for (const child of c.data.people) {
      const sameParents = (child.father === u.a && child.mother === u.b) || (child.father === u.b && child.mother === u.a)
      const cb = birthOf(child)
      // Exempt for an adopted child: the adoption, not the birth, is what counts against the marriage.
      if (sameParents && cb && cb.hi <= s.lo && child.parentKind === 'birth') out.push(make('child-after-marriage', 'warn', [child.key, u.a, u.b], `${child.key} (born ${child.birth}) is born before the marriage of ${u.a} and ${u.b} (${u.date}): exception to note`))
    }
  }
  return out
}

const unionUndated: Rule = (c) =>
  c.data.unions
    .filter((u) => u.kind === 'marriage' && u.date === '')
    .map((u) => make('union-undated', 'warn', [u.a, u.b], `the marriage of ${u.a} and ${u.b} has no date`))

// ---- Family links ------------------------------------------------------------------------------

const consanguinity: Rule = (c) => {
  const out: Problem[] = []
  const check = (x: string, y: string, keys: string[], what: string) => {
    if (x === y || !c.people.has(x) || !c.people.has(y)) return
    const ax = ancestorsOrSelf(c, x)
    const ay = ancestorsOrSelf(c, y)
    const shared = [...ax].filter((k) => ay.has(k))
    if (shared.length > 0) out.push(make('consanguinity', 'error', [...keys, ...shared], `${what}: ${x} and ${y} share ancestor${shared.length > 1 ? 's' : ''} ${shared.join(', ')}`))
  }
  for (const u of c.data.unions) check(u.a, u.b, [u.a, u.b], 'spouses')
  for (const child of c.data.people) {
    if (child.father && child.mother) check(child.father, child.mother, [child.key, child.father, child.mother], `parents of ${child.key}`)
  }
  return out
}

const siblingSpacing: Rule = (c) => {
  const out: Problem[] = []
  // Adopted children are not full siblings by birth, so they are left out.
  const kids = c.data.people.filter((p) => p.mother && p.parentKind === 'birth')
  for (let i = 0; i < kids.length; i++) {
    for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i]
      const b = kids[j]
      if (a.mother !== b.mother) continue
      const sa = birthOf(a)
      const sb = birthOf(b)
      if (!sa || !sb) continue
      // Twins share one full date and are allowed.
      if (a.birth === b.birth && /^\d{4}-\d{2}-\d{2}$/.test(a.birth)) continue
      const range = apart(sa, sb)
      const sev = judge(range, [0.75, Infinity], sa.approx || sb.approx)
      // At year precision the spacing is never impossible at any month (siblings a year apart can be 1 month apart), so it stays a warning there.
      if (sev) {
        out.push(make('sibling-spacing', sev, [a.key, b.key, a.mother ?? ''],`full siblings ${a.key} (born ${a.birth}) and ${b.key} (born ${b.birth}) are ${fmtMonths(range)} months apart; at least 9`))
      }
    }
  }
  return out
}

const spouseGap: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const a = personBy(c, u.a)
    const b = personBy(c, u.b)
    const sa = a ? birthOf(a) : null
    const sb = b ? birthOf(b) : null
    if (!a || !b || !sa || !sb) continue
    const range = apart(sa, sb)
    if (judge(range, [-Infinity, 25], sa.approx || sb.approx)) {
      out.push(make('spouse-gap', 'warn', [u.a, u.b], `${u.a} (born ${a.birth}) and ${u.b} (born ${b.birth}) are ${fmt(range)} years apart in age; more than 25`))
    }
  }
  return out
}

const selfRelation: Rule = (c) => {
  const out: Problem[] = []
  for (const u of c.data.unions) {
    const a = personBy(c, u.a)
    const b = personBy(c, u.b)
    if (!a || !b) continue
    let rel = ''
    if (a.father === b.key || a.mother === b.key) rel = `${b.key} is the parent of ${a.key}`
    else if (b.father === a.key || b.mother === a.key) rel = `${b.key} is the child of ${a.key}`
    else if ((a.father && a.father === b.father) || (a.mother && a.mother === b.mother)) rel = `${a.key} and ${b.key} are siblings`
    if (rel) out.push(make('self-relation', 'error', [u.a, u.b], `married, but ${rel}`))
  }
  return out
}

const adoptionAge: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const b = birthOf(child)
    if (!b || child.parentKind !== 'adopted') continue
    for (const key of [child.father, child.mother]) {
      const parent = personBy(c, key)
      const pb = parent ? birthOf(parent) : null
      if (!parent || !pb) continue
      const range = between(b, pb)
      const sev = judge(range, [16, Infinity], b.approx || pb.approx)
      if (sev) out.push(make('adoption-age', sev, [child.key, parent.key], `adopted ${child.key} (born ${child.birth}): adopter ${parent.key} (born ${parent.birth}) is only ${fmt(range)} years older; at least 16`))
    }
  }
  return out
}

const lateChildbirth: Rule = (c) => {
  const out: Problem[] = []
  for (const child of c.data.people) {
    const b = birthOf(child)
    const mother = personBy(c, child.mother)
    const mb = mother ? birthOf(mother) : null
    // Exempt for an adopted child, as for the other birth-age rules.
    if (!b || !mother || !mb || child.parentKind !== 'birth') continue
    const range = between(b, mb)
    if (judge(range, [-Infinity, 42], b.approx || mb.approx)) {
      out.push(make('late-childbirth', 'warn', [child.key, mother.key], `${mother.key} is ${fmt(range)} years old at the birth of ${child.key} (${child.birth}); over 42`))
    }
  }
  return out
}

// ---- Facts -------------------------------------------------------------------------------------

const factInLife: Rule = (c) => {
  const out: Problem[] = []
  for (const f of c.data.facts) {
    const p = personBy(c, f.person)
    const s = span(f.date)
    if (!p || !s) continue
    const b = birthOf(p)
    const e = endOf(c, p)
    if (b) {
      const sev = judge(between(s, b), [0, Infinity], s.approx || b.approx)
      if (sev) out.push(make('fact-in-life', sev, [p.key], `${f.kind} ${f.date} is before the birth of ${p.key} (${p.birth})`))
    }
    if (e) {
      const sev = judge(between(s, e), [-Infinity, 0], s.approx || e.approx)
      if (sev) out.push(make('fact-in-life', sev, [p.key], `${f.kind} ${f.date} is after the end of ${p.key}'s life (${p.death || 'living, ' + c.now})`))
    }
  }
  return out
}

const factAge: Rule = (c) => {
  const limits: Partial<Record<FactKind, Range>> = { Образование: [5, 35], Профессия: [14, Infinity], 'Воинская служба': [17, 60] }
  const out: Problem[] = []
  for (const f of c.data.facts) {
    const p = personBy(c, f.person)
    const s = span(f.date)
    const b = p ? birthOf(p) : null
    const limit = limits[f.kind]
    if (!p || !s || !b || !limit) continue
    const range = between(s, b)
    const sev = judge(range, limit, s.approx || b.approx)
    if (sev) out.push(make('fact-age', sev, [p.key], `${f.kind} ${f.date} at age ${fmt(range)} for ${p.key}; limit ${limitText(limit)}`))
  }
  return out
}

const militaryNote: LangRule = (c, lang) =>
  c.data.facts
    .filter((f) => f.kind === 'Воинская служба' && personBy(c, f.person)?.sex === 'F' && f.note[lang] === '')
    .map((f) => make('fact-age', 'error', [f.person], `military service of ${f.person}, a woman, needs a note in ${lang} saying why`, lang))

const factOrder: Rule = (c) => {
  const out: Problem[] = []
  const profs = datedFacts(c, 'Профессия')
  const edus = datedFacts(c, 'Образование')
  for (const p of c.data.people) {
    const mine = profs.filter((x) => x.f.person === p.key)
    if (mine.length === 0) continue
    const first = Math.min(...mine.map((x) => x.s.lo))
    for (const e of edus) {
      if (e.f.person === p.key && e.s.lo > first) out.push(make('fact-order', 'warn', [p.key], `education ${e.f.date} of ${p.key} comes after the first profession`))
    }
  }
  return out
}

// ---- Names -------------------------------------------------------------------------------------

const namesRequired: LangRule = (c, lang) => {
  const out: Problem[] = []
  for (const p of c.data.people) {
    const n = p.names[lang]
    if (!n.given) out.push(make('names-required', 'error', [p.key], `${p.key} has no ${lang} given name`, lang))
    if (!n.surname && !n.nick) out.push(make('names-required', 'error', [p.key], `${p.key} has no ${lang} surname (a nickname may stand in for it)`, lang))
  }
  for (const pl of c.data.places) {
    if (!pl.names[lang].name) out.push(make('names-required', 'error', [pl.key], `place ${pl.key} has no ${lang} name`, lang))
  }
  return out
}

const duplicates: LangRule = (c, lang) => {
  const out: Problem[] = []
  const seen = new Map<string, string>()
  for (const p of c.data.people) {
    const n = p.names[lang]
    if (!n.given || !n.surname || !p.birth) continue
    const id = `${n.given} ${n.surname} ${p.birth}`
    const other = seen.get(id)
    if (other) out.push(make('duplicates', 'error', [other, p.key], `${other} and ${p.key} are both ${n.given} ${n.surname}, born ${p.birth}`, lang))
    else seen.set(id, p.key)
  }
  return out
}

/** Both languages carry the same things: a name, a note or a caption is filled in both or in neither. */
const parity: Rule = (c) => {
  const out: Problem[] = []
  const check = (keys: string[], what: string, values: Record<Lang, string>) => {
    for (const lang of LANGS) {
      const other: Lang = lang === 'ru' ? 'en' : 'ru'
      if (values[lang] === '' && values[other] !== '') out.push(make('parity', 'error', keys, `${what} of ${keys[0]} is filled in ${other} but empty in ${lang}`, lang))
    }
  }
  for (const p of c.data.people) {
    check([p.key], 'given name', { en: p.names.en.given, ru: p.names.ru.given })
    check([p.key], 'surname', { en: p.names.en.surname, ru: p.names.ru.surname })
  }
  for (const pl of c.data.places) check([pl.key], 'place name', { en: pl.names.en.name, ru: pl.names.ru.name })
  for (const f of c.data.facts) check([f.person], `note of ${f.kind} ${f.date}`, f.note)
  for (const photo of c.data.photos ?? []) {
    check([photo.id], 'occasion', photo.occasion)
    check([photo.id], 'caption', photo.caption)
  }
  return out
}

const enSurnames: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    if (p.sex !== 'F') continue
    const n = p.names.en
    const husband = marriedTo(c, p)
    const father = personBy(c, p.father)
    const fatherSurname = father ? father.names.en.surname : ''
    if (husband && husband.names.en.surname && n.surname !== husband.names.en.surname) {
      const former = formerSpouses(c, p, husband).some((s) => s.names.en.surname === n.surname)
      if (former) out.push(make('en-wife-surname', 'warn', [p.key, husband.key], `${p.key} is married to ${husband.key} but keeps a former husband's surname ${n.surname}`, 'en'))
      else out.push(make('en-wife-surname', 'error', [p.key, husband.key], `${p.key} is married to ${husband.key}; surname should be ${husband.names.en.surname}, not ${n.surname}`, 'en'))
    }
    if (fatherSurname && husband) {
      if (!n.maiden) out.push(make('en-wife-surname', 'warn', [p.key, father?.key ?? ''], `${p.key} has no maiden name; her father's surname is ${fatherSurname}`, 'en'))
      else if (n.maiden !== fatherSurname) out.push(make('en-wife-surname', 'error', [p.key, father?.key ?? ''], `maiden name of ${p.key} should be ${fatherSurname}, her father's, not ${n.maiden}`, 'en'))
    }
    if (fatherSurname && !husband && n.surname !== fatherSurname) {
      out.push(make('en-wife-surname', 'error', [p.key, father?.key ?? ''], `unmarried ${p.key} should carry her birth surname ${fatherSurname}, not ${n.surname}`, 'en'))
    }
  }
  return out
}

/** A man carries his birth father's surname. Adopted children keep the names they were given, so they are left out. */
const enMaleSurname: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    if (p.sex !== 'M' || p.parentKind !== 'birth') continue
    const father = personBy(c, p.father)
    if (!father || !father.names.en.surname || p.names.en.surname === father.names.en.surname) continue
    out.push(make('en-male-surname', 'error', [p.key, father.key], `${p.key}'s surname should be ${father.names.en.surname}, his birth father's, not ${p.names.en.surname}`, 'en'))
  }
  return out
}

const enNoPatronymic: LangRule = (c, lang) => {
  if (lang === 'ru') return []
  return c.data.people
    .filter((p) => Boolean(p.names.en.patronymic))
    .map((p) => make('en-no-patronymic', 'error', [p.key], `${p.key} has an English patronymic, which English names do not carry`, 'en'))
}

const ruEndings: LangRule = (c, lang) => {
  if (lang !== 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    const n = p.names.ru
    if (p.sex === 'M' && FEMALE_END.test(n.surname) && !MALE_END.test(n.surname)) {
      out.push(make('ru-endings', 'error', [p.key], `${p.key} is a man with the female surname ${n.surname}`, 'ru'))
    }
    const husband = marriedTo(c, p)
    if (p.sex === 'F' && husband && husband.names.ru.surname) {
      const want = feminine(husband.names.ru.surname)
      if (n.surname !== want) {
        const former = formerSpouses(c, p, husband).some((s) => s.names.ru.surname && feminine(s.names.ru.surname) === n.surname)
        if (former) out.push(make('ru-endings', 'warn', [p.key, husband.key], `${p.key} is married to ${husband.key} but keeps a former husband's surname ${n.surname}`, 'ru'))
        else out.push(make('ru-endings', 'error', [p.key, husband.key], `${p.key} is married to ${husband.key}; surname should be ${want}, not ${n.surname}`, 'ru'))
      }
    }
    const father = personBy(c, p.father)
    if (!father || !father.names.ru.surname) continue
    const want = p.sex === 'M' ? father.names.ru.surname : feminine(father.names.ru.surname)
    if (p.sex === 'F' && husband) {
      if (!n.maiden) out.push(make('ru-endings', 'warn', [p.key, father.key], `${p.key} has no maiden name; from father ${father.key} it is ${want}`, 'ru'))
      else if (n.maiden !== want) out.push(make('ru-endings', 'error', [p.key, father.key], `maiden name of ${p.key} should be ${want}, not ${n.maiden}`, 'ru'))
    } else if (n.surname !== want) {
      out.push(make('ru-endings', 'error', [p.key, father.key], `${p.key}'s surname should be ${want} (from father ${father.key}), not ${n.surname}`, 'ru'))
    }
  }
  return out
}

const ruPatronymic: LangRule = (c, lang) => {
  if (lang !== 'ru') return []
  const out: Problem[] = []
  for (const p of c.data.people) {
    const pat = p.names.ru.patronymic ?? ''
    if (!pat) {
      out.push(make('ru-patronymic', 'error', [p.key], `${p.key} has no Russian patronymic`, 'ru'))
      continue
    }
    const father = personBy(c, p.father)
    if (!father) continue
    const stem = PATRONYMICS.get(father.names.ru.given)
    if (!stem) {
      out.push(make('ru-patronymic', 'warn', [p.key, father.key], `no patronymic known for the name ${father.names.ru.given} of ${father.key}; ${p.key}'s ${pat} is not checked`, 'ru'))
      continue
    }
    const want = p.sex === 'F' ? stem.f : stem.m
    if (pat !== want) out.push(make('ru-patronymic', 'error', [p.key, father.key], `${p.key}'s patronymic should be ${want} (from father ${father.key}), not ${pat}`, 'ru'))
  }
  return out
}

// ---- Photos ------------------------------------------------------------------------------------
// Who is shown is checked against the people's lives; a person who is not in the tables is reported by unknown-keys.

const photoYear: Rule = (c) =>
  (c.data.photos ?? [])
    .filter((ph) => !/^\d{4}$/.test(ph.year))
    .map((ph) => make('photo-year', 'error', [ph.id], `photo ${ph.id} has the year "${ph.year}"; a 4-digit year is required`))

const photoId: Rule = (c) => {
  const out: Problem[] = []
  const seen = new Set<string>()
  for (const ph of c.data.photos ?? []) {
    if (seen.has(ph.id)) out.push(make('photo-id', 'error', [ph.id], `photo id ${ph.id} is used by more than one photo`))
    seen.add(ph.id)
  }
  return out
}

const photoPeople: Rule = (c) => {
  const out: Problem[] = []
  for (const ph of c.data.photos ?? []) {
    const seen = new Set<string>()
    for (const key of ph.people) {
      if (seen.has(key)) out.push(make('photo-people', 'error', [ph.id, key], `photo ${ph.id} shows ${key} more than once`))
      seen.add(key)
    }
    // A portrait is a photo too; a photo meant as a group needs at least two people. Reported as a warning.
    if (seen.size < 2) out.push(make('photo-people', 'warn', [ph.id, ...seen], `photo ${ph.id} shows ${seen.size} people; at least 2 expected`))
  }
  return out
}

/** A pictured person must be alive in the photo year: before the birth year is an error, the birth year itself a warning; likewise after and at the death year. */
const photoAlive: Rule = (c) => {
  const out: Problem[] = []
  for (const ph of c.data.photos ?? []) {
    if (!/^\d{4}$/.test(ph.year)) continue
    const y = Number(ph.year)
    for (const key of new Set(ph.people)) {
      const p = personBy(c, key)
      if (!p) continue
      const b = birthOf(p)
      if (b) {
        const by = Math.floor(b.lo)
        if (y < by) out.push(make('photo-alive', b.approx ? 'warn' : 'error', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) before being born (${p.birth})`))
        else if (y === by) out.push(make('photo-alive', 'warn', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) in the birth year ${p.birth}: check the month`))
      }
      const d = p.death !== '' ? span(p.death) : null
      if (d) {
        const dy = Math.floor(d.lo)
        if (y > dy) out.push(make('photo-alive', d.approx ? 'warn' : 'error', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) after dying (${p.death})`))
        else if (y === dy) out.push(make('photo-alive', 'warn', [ph.id, key], `${key} is shown in photo ${ph.id} (${ph.year}) in the death year ${p.death}: check the month`))
      }
    }
  }
  return out
}

// ---- The run -----------------------------------------------------------------------------------

const GENERIC: Rule[] = [
  keyUnique, unknownKeys, dates, factKind, factPlace,
  placeParent, placeRegion, parents, reachable, parity,
  parentAge, fatherDeath, deathAfterBirth, maxAge, unionAge, unionBeforeDeath, overlapping, childAfterMarriage, unionUndated,
  factInLife, factAge, factOrder,
  consanguinity, siblingSpacing, spouseGap, selfRelation, adoptionAge, lateChildbirth,
  motherDeath, unionEndOrder, unionEndDeath, photoYear, photoId, photoPeople, photoAlive,
]
const BY_LANG: LangRule[] = [namesRequired, duplicates, militaryNote, topCountryName, enSurnames, enMaleSurname, enNoPatronymic, ruEndings, ruPatronymic]

/** Every problem in the family: the language-neutral checks once, the language ones for each of English and Russian. */
export function checkFamily(data: DemoFamilyData, opts: CheckOptions = {}): Problem[] {
  const c = context(data, opts.now ?? DEFAULT_NOW)
  const out: Problem[] = GENERIC.flatMap((rule) => rule(c))
  for (const lang of LANGS) out.push(...BY_LANG.flatMap((rule) => rule(c, lang)))
  return out
}

/** Counts per rule and per severity. */
export function summarize(problems: Problem[]): Summary {
  const summary: Summary = { errors: 0, warnings: 0, byRule: {} }
  for (const p of problems) {
    const row = summary.byRule[p.rule] ?? { errors: 0, warnings: 0 }
    if (p.severity === 'error') {
      row.errors++
      summary.errors++
    } else {
      row.warnings++
      summary.warnings++
    }
    summary.byRule[p.rule] = row
  }
  return summary
}
