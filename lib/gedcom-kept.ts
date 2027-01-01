// What a GEDCOM file says that no field of a card takes — a cause of death, a second birth record, a note on a marriage,
// the author of a source — kept with a person as the file wrote it, so an import loses nothing. Pure.
import { child, longText, val, type GedLine } from './gedcom-lines'
import { eachUnread, pointersOf } from './gedcom-unread'

type Records = Map<string, GedLine>

/** What a pointer stands for, in words: the number of a record means nothing outside its file. */
function named(records: Records, pointer: string) {
  const r = records.get(pointer)
  if (!r) return pointer
  if (r.tag === 'INDI') return val(r, 'NAME').replace(/\//g, '').replace(/\s+/g, ' ').trim() || pointer
  if (r.tag === 'SOUR') return val(r, 'TITL') || val(r, 'ABBR') || pointer
  if (r.tag === 'REPO') return val(r, 'NAME') || pointer
  if (r.tag === 'OBJE') return r.children.filter((c) => c.tag === 'FILE').map(longText).join(', ') || pointer
  return longText(r) || pointer
}

/** One line of the file as it is written; a value over several lines stays over several. */
function written(records: Records, l: GedLine) {
  const value = /^@[^@]+@$/.test(l.value) ? named(records, l.value) : longText(l)
  const [first, ...rest] = value.split('\n')
  return [`${l.level} ${l.tag}${first ? ` ${first}` : ''}`, ...rest.map((x) => `${l.level + 1} CONT ${x}`)]
}

const whole = (records: Records, l: GedLine): string[] => [...written(records, l), ...l.children.filter((c) => c.tag !== 'CONT' && c.tag !== 'CONC' && c.tag !== 'CHAN').flatMap((c) => whole(records, c))]

/**
 * The lines to keep for each person's record. A family's lines go to one of the couple — a living one first, so that they
 * are shown to nobody who may not see that person. A source's own lines go once, to the first person who cites it.
 */
export function keptLines(roots: GedLine[], living: (record: GedLine) => boolean): Map<GedLine, string[]> {
  const records: Records = new Map(roots.filter((r) => r.xref).map((r) => [r.xref!, r]))
  const unread = new Map<GedLine, Map<GedLine, GedLine[]>>()
  eachUnread(roots, (root, chain, line) => {
    // The author of the file is about the file, not about the family.
    if (line.tag === 'SUBM' || line === root) return
    const own = unread.get(root) ?? new Map<GedLine, GedLine[]>()
    own.set(line, chain)
    unread.set(root, own)
  })
  /** The unread lines of one record, each under the lines it belongs to, which are written once. */
  const linesOf = (root: GedLine) => {
    const out: string[] = []
    const opened = new Set<GedLine>()
    for (const [line, chain] of unread.get(root) ?? []) {
      for (const parent of chain) if (!opened.has(parent)) { opened.add(parent); out.push(...written(records, parent)) }
      out.push(...whole(records, line))
    }
    return out
  }
  const out = new Map<GedLine, string[]>()
  const add = (to: GedLine, lines: string[]) => { if (lines.length) out.set(to, [...(out.get(to) ?? []), ...lines]) }
  const cited: [GedLine, Set<string>][] = []
  for (const r of roots) if (r.tag === 'INDI') { add(r, linesOf(r)); cited.push([r, pointersOf(r, 'SOUR')]) }
  for (const r of roots) {
    if (r.tag !== 'FAM') continue
    const members = ['HUSB', 'WIFE', 'CHIL'].flatMap((tag) => r.children.filter((c) => c.tag === tag).map((c) => records.get(c.value))).filter((x): x is GedLine => x?.tag === 'INDI')
    const couple = members.slice(0, [child(r, 'HUSB'), child(r, 'WIFE')].filter(Boolean).length || 1)
    const to = couple.find(living) ?? members[0]
    if (!to) continue
    cited.push([to, pointersOf(r, 'SOUR')])
    const lines = linesOf(r)
    if (lines.length) add(to, [`0 FAM ${couple.map((m) => named(records, m.xref ?? '')).join(' + ')}`, ...lines])
  }
  const told = new Set<string>()
  for (const [person, sources] of cited) {
    for (const id of sources) {
      const source = records.get(id)
      if (!source || source.tag !== 'SOUR' || told.has(id)) continue
      told.add(id)
      const repo = records.get(child(source, 'REPO')?.value ?? '')
      const lines = [...linesOf(source), ...(repo ? linesOf(repo) : [])]
      if (lines.length) add(person, [`0 SOUR ${named(records, id)}`, ...lines])
    }
  }
  return out
}
