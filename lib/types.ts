export type Role = 'owner' | 'editor' | 'reader'
export const CHART_SCOPES = ['all', 'ancestors', 'descendants', 'near', 'hourglass'] as const
export type Sex = 'M' | 'F' | 'U'
export type Certainty = 'documented' | 'family' | 'assumed'
export type ParentKind = 'birth' | 'adopted' | 'foster' | 'step'
export type UnionKind = 'marriage' | 'civil'
import { isLiving } from './life'
import { collator, langDef, langOf, type Lang } from './languages'
import { DASH, formatDate, ISO_STYLE, isDateFormat, parseStored, type DateStyle } from './dates-format'
export type { Lang }
export type UnionEnd = '' | 'divorced' | 'separated' | 'widowed'

export interface Person {
  id: string
  givenName: string
  surname: string
  maidenName: string
  patronymic: string
  otherNames: string
  sex: Sex
  birthDate: string
  birthYear: number | null
  birthPlace: string
  deathDate: string
  deathYear: number | null
  deathPlace: string
  /** Which records of the Places list the birth and death places mean, when the text alone cannot say. */
  birthPlaceId?: string | null
  deathPlaceId?: string | null
  living: boolean
  /** Hidden from readers like the living. */
  keepPrivate?: boolean
  /** Known to have had no children, or never to have married: not the same as not knowing. */
  noChildren?: boolean
  neverMarried?: boolean
  certainty: Certainty
  avatarMediaId: string | null
  avatarCrop: string | null
  updatedAt: number
  /** Living relative hidden from a reader: position in the graph only, no data. */
  hidden?: boolean
  tags: string[]
  facts: Fact[]
  sources: Source[]
  claims: Claim[]
  /** Genogram markers: roles, patterns and events of a life, from the catalogue in lib/genogram.ts or the archive's own. */
  markers?: Marker[]
}

/** Who may see a marker besides editors. Unset: readers see it unless its kind is sensitive. */
export type MarkerVisibility = 'readers' | 'editors'

/** One genogram marker on a card: a kind from the catalogue (or the archive's own), with what is known about it. */
export interface Marker {
  id: string
  /** A catalogue id ("money.patron") or the id of one of the archive's own kinds. */
  kind: string
  note?: string
  /** Years or dates as written: "1930", "~1950". */
  from?: string
  to?: string
  /** Where it is known from: a document, or who told it. */
  source?: string
  certainty?: Certainty
  visibility?: MarkerVisibility
}

/** Stored direction of a tie: A towards B, or both ways. B towards A is stored as A and B swapped (lib/genogram-ties.ts). */
export type TieDirection = 'forward' | 'mutual'

/**
 * A relationship line between two people, beyond kinship: close, cut off, in conflict, one cared for the other. A kind from
 * the catalogue (lib/genogram-ties.ts) or, later, the archive's own. The same two people may have several over time.
 */
export interface Tie {
  id: string
  aId: string
  bId: string
  kind: string
  direction: TieDirection
  note?: string
  /** Years or dates as written: "1930", "~1950". */
  from?: string
  to?: string
  /** Where it is known from: a document, or who told it. */
  source?: string
  certainty?: Certainty
  visibility?: MarkerVisibility
}

export type ClaimField = 'birthDate' | 'birthPlace' | 'deathDate' | 'deathPlace' | 'givenName' | 'patronymic' | 'surname' | 'maidenName'
export type Reliability = 'original' | 'copy' | 'transcript' | 'witness' | 'hearsay' | 'guess'

export interface Claim {
  id: string
  field: ClaimField
  value: string
  sourceId: string | null
  status: 'accepted' | 'possible' | 'rejected'
  /** Why it was rejected. */
  reason: string
  at: number
}

export interface Source {
  id?: string
  reliability?: Reliability
  /** The archive, book or person it comes from. */
  title: string
  /** Fond, inventory and file, or any other reference. */
  ref: string
  /** Sheet or page. */
  page: string
  url: string
  /** The entry within the source: its number in a church book, a line in a census. */
  record?: string
  /** When the document itself was written, not the event it records. */
  date?: string
  /** The words of the record as read, kept beside the image they come from. */
  transcription?: string
  /** Where the source is kept, among the archive's repositories. */
  repositoryId?: string
}

export interface PlaceName { name: string; years: string }
export interface Place { id: string; name: string; kind: string; parentId: string | null; otherNames: PlaceName[]; lat: number | null; lon: number | null; note: string }
export interface Repository { id: string; name: string; address: string; url: string; note: string }
export interface Contacts { phone: string; email: string; address: string; note: string }

export interface Fact {
  /** Set when the fact is added in the app, so two devices editing one fact can tell it apart. */
  id?: string
  kind: string
  date: string
  place: string
  /** The record of the Places list the place above means, when its text alone cannot say. */
  placeId?: string | null
  note: string
  source?: string
  /** What the kind asks for besides: a unit and a rank, a height. Keys are those in lib/fact-kinds. */
  fields?: Record<string, string>
  /** Who else was there, and as whom: godparents, witnesses, the priest. */
  people?: FactPerson[]
}

/** Someone at an event, with a card or only a name as the record gives it. */
export interface FactPerson {
  personId: string | null
  name: string
  role: string
}

export interface ParentLink {
  id: string
  parentId: string
  childId: string
  kind: ParentKind
  certainty: Certainty
}

/** How a union stands: an end date with no stated reason reads as a divorce, as GEDCOM files write it. */
/** A complete family file that holds nothing: what "Delete the whole chart" sends, and the one empty replacement the server takes. */
export const EMPTY_TREE = '0 HEAD\n0 TRLR'

export const unionEnd = (u: { endDate: string; endKind?: UnionEnd }): UnionEnd => u.endKind || (u.endDate ? 'divorced' : '')

export interface Union {
  id: string
  aId: string
  bId: string
  kind: UnionKind
  startDate: string
  endDate: string
  /** Optional: older data and exports have none. */
  endKind?: UnionEnd
  place: string
  placeId?: string | null
  certainty: Certainty
}

export interface Graph {
  persons: Person[]
  parentChild: ParentLink[]
  unions: Union[]
  /** Relationship lines between people. Optional so the fixtures and demo builders that make a Graph need not list them. */
  ties?: Tie[]
  /** The ids of the people who have a biography: a card knows which tab to open on before its pages are read. */
  withPages?: string[]
}

/** Whether this person can talk to the assistant now, and if not, why. */
export type AssistantState = { ready: true } | { ready: false; reason: 'no-key' | 'off' | 'readers'; canFix: boolean }

export interface Me {
  id: string
  name: string
  role: Role
  personId: string | null
  /** Came through a link for viewing and has no account. */
  guest?: boolean
}

export interface PageMeta {
  id: string
  personId: string
  parentPageId: string | null
  title: string
  icon: string
  position: number
  updatedAt: number
}

export interface Page extends PageMeta {
  content: string
  /** The size of each picture the text shows, so its place is kept before the picture comes. */
  pictures?: Record<string, [width: number, height: number]>
}

export interface MediaTag {
  id: string
  mediaId: string
  /** Empty for someone without a card; `label` then says who. */
  personId: string | null
  label: string | null
  x: number | null
  y: number | null
  w: number | null
  h: number | null
}

export interface Media {
  id: string
  kind: 'image' | 'file'
  originalName: string
  mime: string
  width: number
  height: number
  caption: string
  date: string
  place: string
  createdAt: number
  tags: MediaTag[]
}

/** What a history entry was about, for the icon beside it. */
export type HistoryKind = 'person' | 'person-added' | 'person-removed' | 'people' | 'relation' | 'page' | 'photo' | 'story' | 'place' | 'source' | 'contact' | 'chronicle' | 'marker' | 'access' | 'undo' | 'redo' | 'other'

export interface HistoryEntry {
  id: string
  at: number
  actorName: string
  userId: string
  /** Made through a key by a program, not by a person in the app. */
  byAgent: boolean
  summary: string
  /** What kind of thing changed. Not sent to readers. */
  pageId?: string
  pageIcon?: string
  /** Undoing creation removes these pages even if someone has edited them since. */
  addsPages?: boolean
  kind?: HistoryKind
  /** What exactly changed, in words. Not sent to readers. */
  details?: { label: string; before: string | null; after: string | null; personId?: string; prose?: boolean }[]
  /** The people this entry added, changed or removed. Not sent to readers. */
  people?: { id: string; name: string; change: 'added' | 'updated' | 'removed' }[]
  personIds: string[]
  undoOf: string | null
  undoneAt: number | null
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** The language names are written in on this page: the archive's, which is the language of its data. A server passes the language it means. */
const nameLang = (): Lang | undefined => (typeof document === 'undefined' ? undefined : langOf(document.documentElement.dataset.archiveLang ?? document.documentElement.lang))

/**
 * "Anna Petrova", or "Petrova Anna" in a language the registry says writes the surname first (Chinese, Japanese, Korean, Hungarian,
 * Vietnamese). Without a language it reads the page's archive language, and a server without one writes the given name first.
 */
export const personName = (p: Pick<Person, 'givenName' | 'surname'>, lang: Lang | undefined = nameLang()) =>
  (lang && langDef(lang).nameOrder === 'surname-first' ? [p.surname, p.givenName] : [p.givenName, p.surname]).filter(Boolean).join(' ').trim()

/** The full name as the language's culture writes it: "Иван Петрович Иванов" where the registry says people carry a patronymic, and the order above. */
export const fullName = (p: Pick<Person, 'givenName' | 'surname'> & { patronymic?: string }, lang: Lang | undefined = nameLang()) =>
  (lang && langDef(lang).nameOrder === 'surname-first' ? [p.surname, p.givenName] : [p.givenName, lang && langDef(lang).patronymic ? p.patronymic : '', p.surname]).filter(Boolean).join(' ').trim()

/** Orders two people by the name the language writes first, in the language's own alphabet ("ä" in German, "ñ" in Spanish, "ё" in Russian). */
export const compareNames = (a: Pick<Person, 'givenName' | 'surname'>, b: Pick<Person, 'givenName' | 'surname'>, lang: Lang | undefined = nameLang()) =>
  collator(lang ?? 'en').compare(personName(a, lang), personName(b, lang))

let serverOpenEnd: (() => string) | null = null
/** The server says how a living person's open range ends in the archive's language; a browser reads the language of its page. */
export const setOpenEnd = (f: () => string) => { serverOpenEnd = f }
/** The page's own word for it comes from the registry: this file cannot reach the tables. The server's word is the phrase "now" in them. */
// Dates belong to the archive's data, so they keep its language even when the interface is read in another.
const openEnd = () => (typeof document !== 'undefined'
  ? langDef(langOf(document.documentElement.dataset.archiveLang ?? document.documentElement.lang)).openEnd
  : serverOpenEnd?.() ?? 'now')

/** The server says how dates are read for the person being answered (their format, else the archive's); a browser reads its own page. */
let serverDateStyle: (() => DateStyle) | null = null
export const setDateStyle = (f: () => DateStyle) => { serverDateStyle = f }
/** How this page reads dates: the format chosen in Settings (set on the root element by the app) and the language of the interface. */
export const pageDateStyle = (): DateStyle => {
  if (typeof document === 'undefined') return serverDateStyle?.() ?? { format: 'auto', lang: 'en' }
  const root = document.documentElement.dataset.dateFormat
  return { format: isDateFormat(root) ? root : 'auto', lang: langOf(document.documentElement.lang) }
}

/** The words of a life line, one per end: a date as the reader's format writes it, `whole` when it is a real date (which must not break inside) and not a free text. */
export function lifeParts(p: Person, unknown = '?', open: string = openEnd(), style: DateStyle = pageDateStyle()): { text: string; whole: boolean }[] {
  const raw = (date: string, year: number | null) => date || (year ? String(year) : '')
  const b = raw(p.birthDate, p.birthYear), d = raw(p.deathDate, p.deathYear)
  const part = (v: string) => ({ text: formatDate(v, style.lang, { format: style.format }), whole: !!parseStored(v) })
  // One date alone would not say whether it is a birth or a death, so a living person's range stays open.
  if (isLiving(p)) return b ? [part(b), { text: open, whole: false }] : []
  if (!b && !d) return []
  return [b ? part(b) : { text: unknown, whole: false }, d ? part(d) : { text: unknown, whole: false }]
}

export const lifeYears = (p: Person, unknown = '?', open: string = openEnd(), style: DateStyle = pageDateStyle()): string => lifeParts(p, unknown, open, style).map((x) => x.text).join(DASH)

/** A life's years for a tool or a file: dates in ISO whatever the person reads, joined by a plain dash. */
export const lifeYearsData = (p: Person, unknown = '?'): string => lifeParts(p, unknown, openEnd(), ISO_STYLE).map((x) => x.text).join(' – ')

/** A date cut to its year, keeping "~", "<" and ">": "1952-06-09" gives "1952", "~1895-03" gives "~1895". Text with no year stays as it is. */
export const yearLabel = (date: string): string => {
  const text = (date ?? '').trim()
  const y = yearOf(text)
  return y ? `${/^[~<>]/.test(text) ? text[0] : ''}${y}` : text
}

/** Years only, for rows where the name needs the room (pickers, lists in dialogs): "1952-06-09 – now" gives "1952 – now". */
export function lifeYearsShort(p: Person, unknown = '?', open: string = openEnd()): string {
  const b = yearLabel(p.birthDate || (p.birthYear ? String(p.birthYear) : ''))
  const d = yearLabel(p.deathDate || (p.deathYear ? String(p.deathYear) : ''))
  if (isLiving(p)) return b ? `${b}${DASH}${open}` : ''
  if (!b && !d) return ''
  return `${b || unknown}${DASH}${d || unknown}`
}

/** First number that looks like a year: "~1876" → 1876, "1883 или 1886" (1883 or 1886) → 1883. */
export function yearOf(date: string): number | null {
  // A year of another calendar or before our era is not a year to count ages by.
  if (/\b(?:HEBREW|FRENCH_R)\b|\bBCE\b|\bB\.C\./i.test(date)) return null
  const m = date.match(/\b(\d{4})\b/) ?? date.match(/(\d{3,4})/)
  return m ? Number(m[1]) : null
}

/** Someone's words. Not a fact, even when it is the only thing known. */
export interface Story {
  id: string
  title: string
  body: string
  tellerId: string | null
  tellerName: string
  toldOn: string
  about: string[]
  hasAudio: boolean
  durationSec: number | null
  /** Seen by editors only; never sent to a reader. */
  keepPrivate?: boolean
  createdBy: string
  createdAt: number
  updatedAt: number
}

/** Groups a person can see. A `case:` tag only remembers which research case a card came from. */
export const shownTags = (tags: string[]) => tags.filter((t) => !t.startsWith('case:'))

/** How many facts and sources one card holds, as `personInput` has it (tests/import-room.test.ts): an import that stops earlier loses what the card has room for. */
export const FACTS_PER_CARD = 1000, SOURCES_PER_CARD = 100
