// What the checker shares: dates as spans of fractional years (a year-only date only ever gives a warning, never a false
// error), names, and the tables read into one context. Pure: no I/O, no app code but the tables' types.
import type { DemoFamilyData, FactKind, Lang, PersonRow, PlaceRow, UnionRow } from '../../../lib/demo-data/demo-family-types'

export type Severity = 'error' | 'warn'
export type Problem = { rule: string; severity: Severity; lang?: Lang; keys: string[]; message: string }
export type CheckOptions = { now?: number }
export type Summary = { errors: number; warnings: number; byRule: Record<string, { errors: number; warnings: number }> }
/** A date as a stretch of years: lo..hi. precise = a month is given; approx = marked '~'. */
export type Span = { lo: number; hi: number; precise: boolean; approx: boolean }
export type Range = [lo: number, hi: number]
export const LANGS: Lang[] = ['en', 'ru']
export const FACT_KINDS: FactKind[] = ['Профессия', 'Образование', 'Место жительства', 'Воинская служба']
/** The calendar year a living person is aged by, unless the caller gives `now`. */
export const DEFAULT_NOW = 2026
const DATE = /^(~)?(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/
export const ENGLISH_TOP = ['United States', 'United Kingdom']
export const FEMALE_END = /(ова|ева|ина|ская|ая)$/
export const MALE_END = /(ов|ев|ин|ский|ой)$/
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
export function between(event: Span, origin: Span): Range {
  return [event.lo - origin.hi, event.hi - origin.lo]
}
/** 'error' when the whole range falls outside the limit, 'warn' when only part of it does or the date is approximate. */
export function judge(range: Range, limit: Range, approx: boolean): Severity | null {
  const [a, b] = range
  if (b < limit[0] || a > limit[1]) return approx ? 'warn' : 'error'
  if (a < limit[0] || b > limit[1]) return 'warn'
  return null
}
export function fmt([a, b]: Range): string {
  const x = Math.round(a)
  const y = Math.round(b)
  return x === y ? String(x) : `${x}–${y}`
}
export function limitText([a, b]: Range): string {
  if (a === -Infinity) return `${b} or less`
  if (b === Infinity) return `${a} or more`
  return `${a}–${b}`
}
export const make = (rule: string, severity: Severity, keys: string[], message: string, lang?: Lang): Problem =>
  lang ? { rule, severity, lang, keys, message } : { rule, severity, keys, message }
type Ctx = {
  data: DemoFamilyData
  now: number
  people: Map<string, PersonRow>
  places: Map<string, PlaceRow>
  placeAt: Map<string, number>
}
export type Rule = (c: Ctx) => Problem[]
export type LangRule = (c: Ctx, lang: Lang) => Problem[]
export function context(data: DemoFamilyData, now: number): Ctx {
  return {
    data,
    now,
    people: new Map<string, PersonRow>(data.people.map((p): [string, PersonRow] => [p.key, p])),
    places: new Map<string, PlaceRow>(data.places.map((p): [string, PlaceRow] => [p.key, p])),
    placeAt: new Map<string, number>(data.places.map((p, i): [string, number] => [p.key, i])),
  }
}
export const personBy = (c: Ctx, key: string | undefined): PersonRow | undefined => (key ? c.people.get(key) : undefined)
export const birthOf = (p: PersonRow): Span | null => span(p.birth)
/** The end of a life: its death, or the year `now` for someone living. Null when the death is not a date. */
export function endOf(c: Ctx, p: PersonRow): Span | null {
  if (p.death === '') return { lo: c.now, hi: c.now + 1, precise: true, approx: false }
  return span(p.death)
}
/** A person and every ancestor through parent links (adopted included). */
export function ancestorsOrSelf(c: Ctx, key: string): Set<string> {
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
export function apart(x: Span, y: Span): Range {
  const [lo, hi] = between(y, x)
  if (lo >= 0) return [lo, hi]
  if (hi <= 0) return [-hi, -lo]
  return [0, Math.max(-lo, hi)]
}
export function fmtMonths([a, b]: Range): string {
  const x = Math.round(a * 12)
  const y = Math.round(b * 12)
  return x === y ? `${x}` : `${x}–${y}`
}
function parentKeys(c: Ctx, key: string): string[] {
  const p = c.people.get(key)
  return p ? [p.father, p.mother].filter((k): k is string => Boolean(k)) : []
}
export function isOwnAncestor(c: Ctx, key: string): boolean {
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
export function placeLoops(c: Ctx, key: string): boolean {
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
export function marriages(c: Ctx, p: PersonRow): Array<{ u: UnionRow; spouse: PersonRow }> {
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
export function marriedTo(c: Ctx, p: PersonRow): PersonRow | undefined {
  return currentMarriage(c, p)?.spouse
}
/** Other spouses of a person: a former husband's surname is accepted for a woman only as a warning. */
export function formerSpouses(c: Ctx, p: PersonRow, current: PersonRow): PersonRow[] {
  return marriages(c, p).map((m) => m.spouse).filter((s) => s.key !== current.key)
}
export function datedFacts(c: Ctx, kind: FactKind): Array<{ f: DemoFamilyData['facts'][number]; s: Span }> {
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
