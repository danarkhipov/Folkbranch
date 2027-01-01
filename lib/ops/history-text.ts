import { factWords } from '../fact-kinds'
import { changedSpan } from '../history-diff'
import { translate } from '../i18n'
import { LANGS } from '../languages'
import type { Fact, HistoryEntry, HistoryKind, Marker, Source } from '../types'
import { catalogueMarker, markerYears } from '../genogram'
import { tieDef } from '../genogram-ties'
import { archiveLang, dateStyleNow, sayDate, tell } from './app-config'
import { formatDateRange } from '../dates-format'
import { FIELD } from './people'

type Row = Record<string, unknown>
interface Change { table: string; id: string; before: Row | null; after: Row | null }
type NameOf = (id: string) => string

/** Stored as a command; read as what happened. Older entries are in the archive's language of the day, so both are matched. */
const DONE: [string, string][] = [['Add', 'Person added'], ['Delete person', 'Person deleted'], ['Remove relation', 'Relation removed'], ['Delete', 'Deleted'], ['Bulk change', 'Changed at once']]
const KIND: Record<string, string> = { birth: 'birth_masculine', adopted: 'adopted_masculine', foster: 'foster', step: 'step', marriage: 'marriage', civil: 'civil union' }
const CERTAIN: Record<string, string> = { documented: 'documented', family: 'family account', assumed: 'assumption' }
const PLAIN = ['givenName', 'surname', 'maidenName', 'patronymic', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'sex', 'otherNames', 'certainty']

const words = (key: string) => [...new Set(LANGS.map((l) => translate(l, key)))]
const displayValue = (v: unknown) => v === null || v === undefined || v === '' ? null : String(v)
const relationWords = (row: Row | null) => [KIND[String(row?.kind)], CERTAIN[String(row?.certainty)]].filter(Boolean).map((k) => tell(k)).join(', ')
const isRelation = (c: Change) => c.table === 'parentChild' || c.table === 'unions'
const ends = (row: Row | null) => (row ? ('parentId' in row ? [row.parentId, row.childId] : 'aId' in row ? [row.aId, row.bId] : []).map(String) : [])
const isTie = (c: Change) => c.table === 'ties'
/**
 * What a tie says beyond its first line, one field at a time: the entry's own line already names both people and the kind, so a
 * detail carries only what that line cannot: which way it runs (in words), years, how sure, who may see it, the note, the source.
 * A kind is named only when the first line may not (a sensitive one, kept for editors). `a` and `b` are the two people's names.
 */
const tieFields = (row: Row | null, own: (kind: string) => string | undefined, a: string, b: string): [string, string][] => {
  if (!row) return []
  const out: [string, string][] = []
  const def = row.kind === undefined ? undefined : tieDef(String(row.kind))
  // A kind the line names plainly is not said again; a changed kind is the one thing a reader needs, so it always shows.
  if (row.kind !== undefined) out.push([tell('Kind'), def ? tell(def.label) : own(String(row.kind)) ?? String(row.kind)])
  const way = row.direction === 'forward' ? (a && b ? tell('From {a} to {b}').replace('{a}', a).replace('{b}', b) : tell('One way')) : row.direction === 'mutual' ? tell('Both ways') : ''
  if (way) out.push([tell('Direction'), way])
  const years = row.dateFrom === undefined && row.dateTo === undefined ? '' : markerYears({ from: row.dateFrom as string | undefined, to: row.dateTo as string | undefined })
  if (years) out.push([tell('Years'), years])
  if (CERTAIN[String(row.certainty)]) out.push([tell('Certainty'), tell(CERTAIN[String(row.certainty)])])
  const seen = row.visibility === 'editors' ? tell('Editors only') : row.visibility === 'readers' ? tell('Show to readers') : ''
  if (seen) out.push([tell('Who sees it'), seen])
  for (const [label, key] of [[tell('Note'), 'note'], [tell('Source'), 'source']] as const) { const v = displayValue(row[key]); if (v) out.push([label, v]) }
  return out
}
const rowName = (row: Row | null) => (row ? [row.givenName, row.surname].filter(Boolean).join(' ').trim() : '')

/** A chronicle entry as a person names it: its title (in the archive's language, or the first it has), else its date, else its key. */
const chronicleName = (changes: Change[], key: string) => {
  const row = changes.find((c) => c.table === 'chronicle')
  const side = row?.after ?? row?.before
  let title = ''
  try {
    const t = JSON.parse(String(side?.title)) as Record<string, string | undefined>
    title = t[archiveLang()] ?? Object.values(t).find(Boolean) ?? ''
  } catch { /* an entry without a readable title is named by its date */ }
  return title || formatDateRange(String(side?.dateFrom ?? ''), String(side?.dateTo ?? ''), dateStyleNow().lang, { format: dateStyleNow().format }) || key
}

/** The line in the history: what happened, with names, whichever way it was stored. */
export function readableSummary(summary: string, changes: Change[], nameOf: NameOf, original?: string, relationEnds?: (id: string) => string[]) {
  if (original !== undefined) return `${tell('Undone')}: ${original}`
  if (words('Link_relation').some((w) => summary.startsWith(`${w}:`))) {
    const c = changes.find(isRelation)
    // A change keeps only the fields that moved, so the two people may have to be looked up.
    const who = c ? (ends(c.after).some((id) => id !== 'undefined') ? ends(c.after) : (relationEnds?.(c.id) ?? [])) : []
    return who.length ? `${tell('Relation changed')}: ${who.map(nameOf).join(' — ')}` : tell('Relation changed')
  }
  // A chronicle entry is named by its title, not by the key it is stored under.
  const chronicle = /^(Delete chronicle|Chronicle): (.+)$/.exec(summary)
  if (chronicle) return chronicle[1] === 'Chronicle' ? `${tell('Chronicle')}: ${chronicleName(changes, chronicle[2])}` : `${tell('Delete')}: ${tell('Chronicle')} «${chronicleName(changes, chronicle[2])}»`
  // A relationship line's entry already says what it is: "Relationship: A — B · Conflict".
  const onlyTies = changes.length > 0 && changes.every(isTie)
  if (!onlyTies && summary.includes(' — ') && changes.length > 0 && changes.every((c) => !c.before)) return `${tell('New relation')}: ${summary}`
  for (const [command, result] of DONE) for (const w of words(command)) if (summary.startsWith(`${w}:`)) return `${tell(result)}:${summary.slice(w.length + 1)}`
  return summary
}

/** Compare repeated values by count. Adding a second occurrence is still a change. */
function difference(left: string[], right: string[]) {
  const remaining = new Map<string, number>()
  for (const value of right) remaining.set(value, (remaining.get(value) ?? 0) + 1)
  return left.filter(value => {
    const count = remaining.get(value) ?? 0
    if (!count) return true
    remaining.set(value, count - 1)
    return false
  })
}

/** A card's facts as one line each: the kind, then date, place and note when there are any. */
const factLines = (raw: unknown, nameOf: NameOf) => {
  try {
    return (JSON.parse(String(raw)) as Fact[]).map((f) => {
      const people = f.people?.map(p => p.personId ? { ...p, name: `${p.name ? p.name + ' ' : ''}[${tell('card')}: ${nameOf(p.personId) || tell('Untitled')}]` } : p)
      const words = [factWords({ ...f, people }, tell), f.source && `${tell('Source')}: ${f.source}`].filter(Boolean).join('; ')
      return [f.kind, f.date, f.place].filter(Boolean).join(' ') + (words ? ` (${words})` : '')
    })
  } catch { return [] }
}
const sourceLines = (raw: unknown, archiveName: NameOf) => {
  const labels = { original: tell('original document'), copy: tell('copy or extract'), transcript: tell('transcription'), witness: tell('eyewitness account'), hearsay: tell('hearsay'), guess: tell('assumption') }
  try {
    return (JSON.parse(String(raw)) as Source[]).map(s =>
      [s.title, s.ref, s.page, s.record, s.date, s.url, s.transcription,
        s.reliability && labels[s.reliability],
        s.repositoryId && `${tell('Archive')}: ${archiveName(s.repositoryId)}`].filter(Boolean).join(' · '))
  } catch { return [] }
}

/** A card's markers as words: each kind's label, with its years. The archive's own kinds are named by `own`. */
const markerNames = (raw: unknown, own: (kind: string) => string | undefined, allowed?: (m: Marker) => boolean) => {
  try {
    return (JSON.parse(String(raw)) as Marker[]).filter((m) => !allowed || allowed(m)).map((m) => {
      const c = catalogueMarker(m.kind)
      const years = markerYears(m)
      return `${c ? tell(c.label) : own(m.kind) ?? '?'}${years ? ` ${years}` : ''}`
    })
  } catch { return [] }
}

/** The people an entry added, changed or removed, in the order they first appear. */
export function changedPeople(changes: Change[], nameOf: NameOf): NonNullable<HistoryEntry['people']> {
  const out = new Map<string, NonNullable<HistoryEntry['people']>[number]>()
  for (const c of changes) {
    if (c.table !== 'persons') continue
    const change = !c.before ? 'added' : !c.after ? 'removed' : 'updated'
    const known = out.get(c.id)
    if (known) {
      // A person touched twice in one entry is still one person; what happened to them first is the plainest word.
      if (known.change === 'updated' && change !== 'updated') known.change = change
      continue
    }
    out.set(c.id, { id: c.id, name: rowName(c.after ?? c.before) || nameOf(c.id), change })
  }
  return [...out.values()]
}

/** Which kind each table's rows are, most telling first: an entry that touched several is named by the first of them. */
const TABLE_KIND: [string, HistoryKind][] = [
  ['persons', 'person'], ['parentChild', 'relation'], ['unions', 'relation'], ['ties', 'relation'], ['pages', 'page'], ['media', 'photo'], ['mediaTags', 'photo'],
  ['stories', 'story'], ['storyPeople', 'story'], ['places', 'place'], ['repositories', 'source'], ['contacts', 'contact'], ['chronicle', 'chronicle'],
  ['markerKinds', 'marker'], ['user', 'access'], ['invites', 'access'], ['views', 'access'],
]

/** What an entry was about, for its icon. A person who came or went outweighs the links, pages and photos that went with them. */
export function changeKind(changes: Change[]): HistoryKind {
  const persons = changes.filter((c) => c.table === 'persons')
  const made = persons.filter((c) => !c.before).length, gone = persons.filter((c) => !c.after).length
  // An import, a merge, a cleared tree.
  if (made + gone > 1) return 'people'
  if (made) return 'person-added'
  if (gone) return 'person-removed'
  const kind = TABLE_KIND.find(([table]) => changes.some((c) => c.table === table))?.[1] ?? 'other'
  if (kind !== 'person') return kind
  if (persons.length > 1) return 'people'
  const moved = Object.keys(FIELD).filter((k) => JSON.stringify(persons[0].before![k]) !== JSON.stringify(persons[0].after![k]))
  return moved.length === 1 && moved[0] === 'markers' ? 'marker' : 'person'
}

/** Only visible prose, never link targets, attachment URLs or block IDs. */
function pageLines(raw: unknown): { lines: string[]; types: unknown[] } | undefined {
  if (typeof raw !== 'string') return
  try {
    const blocks = JSON.parse(raw)
    if (!Array.isArray(blocks)) return
    const lines: string[] = [], types: unknown[] = []
    const inline = (items: Row[]): string => items.map((item) => {
      if (typeof item.text === 'string') return item.text
      if (Array.isArray(item.content)) return inline(item.content)
      const props = item.props as Row | undefined
      return props?.label ?? props?.name ?? ''
    }).join('')
    const visit = (items: Row[]) => {
      for (const block of items) {
        if (Array.isArray(block.content)) { lines.push(inline(block.content)); types.push(block.type) }
        if (Array.isArray(block.children)) visit(block.children)
      }
    }
    visit(blocks)
    return { lines, types }
  } catch { return }
}

type Detail = NonNullable<HistoryEntry['details']>[number]

function contentDetails(c: Change): Detail[] {
  const { before, after, table } = c
  const out: Detail[] = []
  if (!before || !after) {
    const row = after ?? before
    if (table === 'media' && row?.kind !== 'audio' && row?.originalName) {
      out.push({ label: after ? tell('Photo added') : tell('Photo removed'), before: null, after: null })
    }
    if (table === 'stories' && row) out.push({ label: after ? tell('Story added') : tell('Story removed'), before: null, after: null })
    return out
  }
  const fields = table === 'pages' ? ['title'] : table === 'stories' ? ['title', 'body', 'toldOn'] : table === 'media' ? ['caption', 'date', 'place'] : ['startDate', 'endDate', 'endKind', 'place']
  const labels: Record<string, string> = { title: tell('Title_name'), body: tell('text'), caption: tell('Caption'), date: tell('Date'), toldOn: tell('Date'), place: tell('Place'), startDate: tell('Start date'), endDate: tell('End date'), endKind: tell('Union status') }
  for (const key of fields) {
    if (before[key] === after[key]) continue
    const value = (row: Row) => {
      const v = row[key]
      if (key === 'endKind') return v === 'separated' ? tell('separated') : v === 'divorced' || (!v && row.endDate) ? tell('divorced') : v === 'widowed' ? tell('widowed') : tell('together')
      return typeof v === 'string' && v || null
    }
    out.push({ label: labels[key], before: value(before), after: value(after), prose: key === 'body' || key === 'caption' })
  }
  if (table !== 'pages') return out
  if (before.content === after.content) {
    if (!out.length && (before.icon !== after.icon || before.position !== after.position || before.parentPageId !== after.parentPageId)) {
      out.push({ label: before.icon !== after.icon ? tell('Icon') : tell('Page updated'), before: null, after: null })
    }
    return out
  }
  const a = pageLines(before.content), b = pageLines(after.content)
  if (!a && !b) return out
  const { start, removed, added } = changedSpan(a?.lines ?? [], b?.lines ?? [])
  const was = removed.join('\n').trim(), now = added.join('\n').trim()
  if (was === now) out.push({ label: tell('Page updated'), before: null, after: null })
  else {
    const label = !a || !b || Math.max(removed.length, added.length) > 1 || (added.length ? b : a).types[start] !== 'paragraph' ? tell('text')
      : !was ? tell('Paragraph added') : !now ? tell('Paragraph removed') : tell('Paragraph edited')
    out.push({ label, before: was || null, after: now || null, prose: true })
  }
  return out
}

export function changeDetails(changes: Change[], nameOf: NameOf = () => '', relationEnds?: (id: string) => string[], markerKind: (kind: string) => string | undefined = () => undefined, allowed?: (m: Marker) => boolean, archiveName: NameOf = () => tell('Untitled')): NonNullable<HistoryEntry['details']> {
  const out: NonNullable<HistoryEntry['details']> = []
  // One line between two people is named by the entry's first line; several in one entry say whose each is.
  const several = changes.filter((c) => isRelation(c) || isTie(c)).length > 1
  const touched = new Set(changes.filter((c) => c.table === 'persons').map((c) => c.id))
  for (const c of changes) {
    // Do not unfold whole archives on import, merge or cascading person removal.
    if (!touched.size && ['pages', 'stories', 'media'].includes(c.table)) out.push(...contentDetails(c))
    if (isRelation(c)) {
      if (c.before && c.after && c.table === 'unions') out.push(...contentDetails(c))
      // A new or removed link says who it joined; an edited one keeps its before and after words.
      const was = relationWords(c.before), now = relationWords(c.after)
      const who = [...ends(c.after), ...ends(c.before)].filter((id, i, all) => id !== 'undefined' && all.indexOf(id) === i)
      const names = (who.length ? who : relationEnds?.(c.id) ?? []).map(nameOf).filter(Boolean)
      // Both ends, and which is which: a line between two names says nothing about who is the parent.
      const sides = (c.table === 'parentChild' && names.length === 2 ? `${names[0]} (${tell('Parent')}), ${names[1]} (${tell('Child')})` : c.table === 'unions' && names.length === 2 ? `${names[0]} + ${names[1]}` : names.join(' — '))
      if (!c.before) out.push({ label: tell('Relation added'), before: null, after: displayValue(sides) })
      else if (!c.after) out.push({ label: tell('Relation removed'), before: displayValue(sides), after: null })
      else if (was !== now) out.push({ label: names.length && several ? `${tell('Relationship')} (${names.join(' — ')})` : tell('Relationship'), before: was || null, after: now || null })
      continue
    }
    if (isTie(c)) {
      const who = [...ends(c.after), ...ends(c.before)].filter((id, i, all) => id !== 'undefined' && all.indexOf(id) === i).map(nameOf)
      const [a = '', b = ''] = who
      const was = new Map(tieFields(c.before, markerKind, a, b)), now = new Map(tieFields(c.after, markerKind, a, b))
      for (const label of new Set([...was.keys(), ...now.keys()])) {
        // A new or removed line: the kind is in the first line unless it is a sensitive one; a changed line keeps only what moved.
        if (label === tell('Kind') && (!c.before || !c.after) && !tieDef(String((c.after ?? c.before)!.kind))?.sensitive) continue
        if (was.get(label) === now.get(label)) continue
        out.push({ label: several && who.length ? `${label} (${who.join(' — ')})` : label, before: was.get(label) ?? null, after: now.get(label) ?? null })
      }
      continue
    }
    if (c.table !== 'persons' || !c.before || !c.after) continue
    for (const k of Object.keys(FIELD)) {
      if (JSON.stringify(c.before[k]) === JSON.stringify(c.after[k])) continue
      // More than one card in one entry: each line says whose field it is.
      const label = touched.size > 1 ? `${nameOf(c.id)}: ${tell(FIELD[k])}` : tell(FIELD[k])
      if (k === 'markers') {
        // Which marker came or went, by its name; a changed note or year shows as the marker before and after.
        const was = markerNames(c.before[k], markerKind, allowed), now = markerNames(c.after[k], markerKind, allowed)
        if (allowed && JSON.stringify(was) === JSON.stringify(now)) continue
        const gone = difference(was, now), came = difference(now, was)
        out.push({ label, before: displayValue(gone.join(', ')), after: displayValue(came.join(', ') || (gone.length ? '' : now.join(', '))) })
        continue
      }
      if (k === 'sources') {
        // Which source was added or removed says more than that the list changed.
        const was = sourceLines(c.before[k], archiveName), now = sourceLines(c.after[k], archiveName)
        out.push({ label, before: displayValue(difference(was, now).join(', ')), after: displayValue(difference(now, was).join(', ')) })
        continue
      }
      if (k === 'facts') {
        // Which event came, went or changed, in words: a changed one shows as the fact before and after.
        const was = factLines(c.before[k], nameOf), now = factLines(c.after[k], nameOf)
        out.push({ label, before: displayValue(difference(was, now).join('; ')), after: displayValue(difference(now, was).join('; ')) })
        continue
      }
      if (typeof c.before[k] === 'boolean' && typeof c.after[k] === 'boolean') {
        out.push({ label, before: c.before[k] ? tell('Yes') : tell('No'), after: c.after[k] ? tell('Yes') : tell('No') })
        continue
      }
      const plain = PLAIN.includes(k)
      // A date reads in the format of the person the list is for; what is stored stays as it is.
      const read = (v: unknown) => (k === 'birthDate' || k === 'deathDate' ? displayValue(sayDate(String(v ?? ''))) : displayValue(v))
      out.push({ label, before: plain ? read(c.before[k]) : null, after: plain ? read(c.after[k]) : null })
    }
  }
  return out
}
