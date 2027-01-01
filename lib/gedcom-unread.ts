// What a GEDCOM file holds that a card has no field for, so the preview can say it before anything changes and the import
// can keep it as text (lib/gedcom-kept.ts). The tables below are what parseGedcom reads; a tag that is not in them is
// named by its path ("DEAT.CAUS", "FAM.NOTE").
import { child, FACT_TAGS, MARKER_TAG, parseLines, TIE_TAG, val, type GedLine } from './gedcom-lines'

/** `true`: everything under the tag is read. `one`: only the first of them is. */
type Spec = { [tag: string]: true | Spec }
const ONE = Symbol('one')
const one = (spec: Spec) => Object.assign(spec, { [ONE]: true })
const only = (spec: true | Spec) => typeof spec === 'object' && ONE in spec

/** Housekeeping tags say nothing about the family. */
const HOUSEKEEPING = new Set(['CHAN', 'RIN', 'UID', '_UID', 'CREA', 'RFN', 'AFN', '_APID', '_UPD', 'CONT', 'CONC'])

const CITE: Spec = { PAGE: true, WWW: true, NOTE: true, QUAY: true }
const PLACE: Spec = { MAP: true, FORM: true }
const VITAL: Spec = { DATE: true, PLAC: PLACE, SOUR: CITE, TYPE: true }
/** A fact keeps the first source's title only: no sheet, no second source. */
const FACT: Spec = { TYPE: true, DATE: true, PLAC: PLACE, NOTE: true, SNOTE: true, SOUR: one({}), ASSO: { ROLE: true, RELA: true } }

const PERSON: Spec = {
  NAME: { GIVN: true, SURN: true, NICK: true, TYPE: true, _MARNM: true, SOUR: CITE },
  SEX: true, BIRT: one({ ...VITAL }), DEAT: one({ ...VITAL }),
  FAMC: { PEDI: true, SOUR: CITE }, FAMS: { SOUR: CITE }, ADOP: { FAMC: { ADOP: true }, SOUR: CITE },
  NOTE: true, SNOTE: true, SOUR: CITE, RESN: true, NCHI: true, NMR: true, ASSO: { RELA: true, ROLE: true, SOUR: CITE },
  EVEN: FACT, ...Object.fromEntries(Object.keys(FACT_TAGS).map((tag) => [tag, FACT])),
  [MARKER_TAG]: true, [TIE_TAG]: true,
}
const FAMILY: Spec = { HUSB: true, WIFE: true, CHIL: {}, MARR: one({ DATE: true, PLAC: PLACE, TYPE: true }), DIV: one({ DATE: true }) }
const SEPARATION: Spec = { TYPE: true, DATE: true }
const SOURCE: Spec = { TITL: true, ABBR: true, REPO: {} }
const REPOSITORY: Spec = { NAME: true }
/** Records read elsewhere (notes, files, places) or about the file itself. */
const RECORDS = new Set(['HEAD', 'TRLR', 'SUBM', 'SUBN', 'NOTE', 'SNOTE', 'OBJE', '_PLAC', '_PLAC_DEFN', '_LOC'])
/** A separation is the one event of a couple that is read. */
export const SEPARATED = /separat|разъезд|разлук|separaci/i

/** An unread line: the record it is in, the lines between the record and it, and its path. */
export type Unread = (root: GedLine, chain: GedLine[], line: GedLine, path: string) => void

/** Goes through every line of a file that no field of a card takes. A record of a kind the app does not know is given whole, as its own root. */
export function eachUnread(roots: GedLine[], found: Unread) {
  for (const root of roots) {
    const walk = (line: GedLine, spec: Spec, chain: GedLine[], prefix: string) => {
      const seen = new Set<string>()
      for (const c of line.children) {
        if (HOUSEKEEPING.has(c.tag)) continue
        const under = prefix === 'FAM.' && c.tag === 'EVEN' && SEPARATED.test(val(c, 'TYPE')) ? SEPARATION : spec[c.tag]
        if (!under || (only(under) && seen.has(c.tag))) found(root, chain, c, prefix + c.tag)
        else if (under !== true) walk(c, under, [...chain, c], `${prefix}${c.tag}.`)
        seen.add(c.tag)
      }
    }
    if (root.tag === 'INDI') {
      walk(root, PERSON, [], '')
      const sex = child(root, 'SEX')
      if (sex && !['M', 'F', 'U', ''].includes(sex.value.trim().toUpperCase())) found(root, [], sex, 'SEX X')
      for (const name of root.children.filter((c) => c.tag === 'NAME').slice(1)) {
        const type = child(name, 'TYPE')
        // Only a surname from birth has a field of its own; other names keep their words, not what kind they are.
        if (type && !['maiden', 'birth', ''].includes(type.value.trim().toLowerCase())) found(root, [name], type, 'NAME.TYPE')
      }
    } else if (root.tag === 'FAM') walk(root, FAMILY, [], 'FAM.')
    else if (root.tag === 'SOUR') walk(root, SOURCE, [], 'SOUR.')
    else if (root.tag === 'REPO') walk(root, REPOSITORY, [], 'REPO.')
    else if (!RECORDS.has(root.tag)) found(root, [], root, root.tag)
  }
}

/** Every record id named anywhere under a record. */
export function pointersOf(line: GedLine, tag: string, into: Set<string> = new Set()) {
  for (const c of line.children) {
    if (c.tag === tag && c.value.startsWith('@')) into.add(c.value)
    pointersOf(c, tag, into)
  }
  return into
}

/** `kept`: the lines go onto a person as text; otherwise nobody in the file owns them and they are left behind. */
export function unreadTags(text: string) {
  const roots = parseLines(text)
  const people = new Set(roots.filter((r) => r.tag === 'INDI' && r.xref).map((r) => r.xref!))
  const owned = roots.filter((r) => r.tag === 'INDI' || (r.tag === 'FAM' && r.children.some((c) => ['HUSB', 'WIFE', 'CHIL'].includes(c.tag) && people.has(c.value))))
  const cited = new Set<string>()
  for (const r of owned) pointersOf(r, 'SOUR', cited)
  const repos = new Set<string>()
  for (const r of roots) if (r.tag === 'SOUR' && r.xref && cited.has(r.xref)) { const repo = child(r, 'REPO')?.value; if (repo) repos.add(repo) }
  const kept = (root: GedLine) => (root.tag === 'SOUR' ? cited.has(root.xref ?? '') : root.tag === 'REPO' ? repos.has(root.xref ?? '') : owned.includes(root))
  const ownedSet = new Set(owned)
  const counts = new Map<string, { tag: string; count: number; kept: boolean }>()
  eachUnread(roots, (root, _chain, _line, tag) => {
    const has = root.tag === 'INDI' || root.tag === 'FAM' ? ownedSet.has(root) : kept(root)
    const key = `${has}|${tag}`
    const sum = counts.get(key)
    if (sum) sum.count++
    else counts.set(key, { tag, count: 1, kept: has })
  })
  return [...counts.values()].sort((a, b) => b.count - a.count)
}

/** Each rule: which tags, and the words a person reads for them. The first that fits names the tag. */
const WORDS: [RegExp, string][] = [
  [/(^|\.)OBJE$/, 'links to files'],
  [/^ASSO$/, 'links to other people'],
  [/^ALIA$/, 'other records of the person'],
  [/(^|\.)SUBM$/, 'details of the author'],
  [/(^|\.)(NPFX|NSFX|SPFX)$/, 'name titles and suffixes'],
  [/^NAME\.TYPE$/, 'what kind each other name is'],
  [/(^|\.)(ROMN|FONE)$/, 'romanised and phonetic spellings'],
  [/^SEX X$/, 'sex recorded as X (shown as unknown)'],
  [/^(BIRT|DEAT|FAM\.MARR|FAM\.DIV)$/, 'second records of the same event'],
  [/(^|\.)CAUS$/, 'cause of death'],
  [/(^|\.)AGE$/, 'age at an event'],
  [/^FAM\..*SOUR(\.|$)/, 'sources about couples'],
  [/^(SOUR|REPO)\.|(^|\.)SOUR(\.|$)/, 'details of sources'],
  [/(^|\.)(ADDR|AGNC)$/, 'addresses and institutions of events'],
  [/(^|\.)(NOTE|SNOTE)$/, 'notes on names, events and couples'],
  [/^FAM\.(ENGA|MARB|MARC|MARL|MARS|ANUL|DIVF|CENS|RESI|EVEN)$/, 'other events of a couple'],
  [/(^|\.)(PHON|EMAIL|FAX|WWW)$/, 'phone numbers, e-mails and websites'],
]

/** The words for an unread tag, or the tag itself; tags with the same words are counted together. */
export function unreadSummary(unread: { tag: string; count: number; kept?: boolean }[]) {
  const sums = new Map<string, { words: string; tag: string; count: number; kept: boolean }>()
  for (const u of unread) {
    const words = WORDS.find(([re]) => re.test(u.tag))?.[1] ?? ''
    const kept = !!u.kept, key = `${kept}|${words || u.tag}`
    const sum = sums.get(key)
    if (sum) sum.count += u.count
    else sums.set(key, { words, tag: u.tag, count: u.count, kept })
  }
  return [...sums.values()]
}
