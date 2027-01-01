// GEDCOM 5.5.1 and 7.0 read: a deterministic parser. No model is involved.
import type { Lang, Source } from './types'
import { yearOf } from './types'
import { translatePair, translate } from './i18n'
import { splitPatronymic } from './names'
import { readGedDate, readGedPeriod } from './gedcom-dates'
import { child, FACT_TAGS, longText, MARKER_TAG, parseLines, TIE_TAG, val, type GedLine } from './gedcom-lines'
import { SEPARATED } from './gedcom-unread'
import { keptLines } from './gedcom-kept'
import { presumedLiving } from './life'
import type { Imported, ImportedMarker, ImportedPerson, ImportedTie } from './gedcom-types'

// Spanish and Catalan look the Russian word up in their own table, else take the English.
const word = (lang: Lang, pair: [string, string] | undefined) => (pair ? translatePair(lang, ...pair) : '')
export const roleWord = (rela: string, lang: Lang) => word(lang, ASSOCIATES[rela.toLowerCase()]) || rela || translate(lang, 'Participant')

/** A kind of event the file gives no name for. */
export const eventWord = (lang: Lang) => translate(lang, 'Event')

/** What ASSO says one person was to another, in the archive's words. */
const ASSOCIATES: Record<string, [string, string]> = {
  godfather: ['Крёстный отец', 'Godfather'], godp: ['Крёстный', 'Godparent'], clergy: ['Священник', 'Clergy'], officiator: ['Священник', 'Officiator'], godmother: ['Крёстная мать', 'Godmother'], godparent: ['Крёстный', 'Godparent'],
  witness: ['Свидетель', 'Witness'], friend: ['Друг', 'Friend'], neighbor: ['Сосед', 'Neighbour'], neighbour: ['Сосед', 'Neighbour'],
}

/**
 * A point as genealogy programs write it: a hemisphere letter and an absolute value (N55.7558, W0.73585), a signed
 * decimal (-86.3623), or either with a comma as the decimal mark (N48,6667). Null for anything else, for values out
 * of range, and for the empty 0,0 point.
 */
export function gedCoord(lat: string, lon: string): { lat: number; lon: number } | null {
  const a = coordAxis(lat, 'NS'), b = coordAxis(lon, 'EW')
  if (a === null || b === null || Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0)) return null
  return { lat: a, lon: b }
}

/** One axis. `axes` are its two hemisphere letters, the positive one first. */
function coordAxis(raw: string, axes: string): number | null {
  const m = raw.trim().toUpperCase().match(/^([NSEW]?)([+-]?)(\d+(?:[.,]\d+)?)$/)
  if (!m || (m[1] && m[2]) || (m[1] && !axes.includes(m[1]))) return null
  const value = Number(m[3].replace(',', '.'))
  const negative = m[1] === axes[1] || m[2] === '-'
  // Long float tails from some programs (12.280000000000001) are cut to six decimals.
  return Math.round((negative ? -value : value) * 1e6) / 1e6
}

function bestQuality(person: GedLine) {
  const vital = person.children.filter((c) => ['NAME', 'BIRT', 'DEAT'].includes(c.tag))
  const quays = [person, ...vital].flatMap((l) => l.children.filter((c) => c.tag === 'SOUR')).map((s) => val(s, 'QUAY')).filter((q) => /^[0-3]$/.test(q)).map(Number)
  return quays.length ? Math.max(...quays) : null
}

/** PAGE holds "ref, л. 12" here: a reference and a sheet ("л." stands for sheet), split where we can tell them apart. Spanish and Catalan archives also read "pág.", "fol." and the like. */
function pageOf(v: string, lang: Lang) {
  // A real reference is a line; a longer text is kept whole (and the pattern below stays cheap).
  const m = v.length > 500 ? null : v.match(lang === 'es' || lang === 'ca' ? /^(.*?)(?:,\s*)?(?:л\.|лист|p\.|page|pág\.|pàg\.|fol\.|folio|foli)\s*(\S+)$/i : /^(.*?)(?:,\s*)?(?:л\.|лист|p\.|page)\s*(\S+)$/i)
  return m ? { ref: m[1], page: m[2] } : { ref: v, page: '' }
}

function uniqueSources(list: Source[]) {
  const seen = new Set<string>()
  return list.filter((s) => { const k = JSON.stringify(s); return !seen.has(k) && !!seen.add(k) })
}

export function parseGedcom(text: string, lang: Lang = 'ru'): Imported {
  const roots = parseLines(text)
  const head = roots.find((r) => r.tag === 'HEAD')
  const version = (head && val(child(head, 'GEDC'), 'VERS')) || '?'
  // GEDCOM 7 escapes only a leading @ in a line string. Pointer payloads and xrefs stay untouched.
  const pointers = new Set(['FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'ASSO', 'SOUR', 'SNOTE', 'REPO', 'OBJE', 'SUBM', '_WITH'])
  if (!version.startsWith('7.')) pointers.add('NOTE')
  const unescape = (line: GedLine) => {
    const isPointer = pointers.has(line.tag) && /^@[^@]+@$/.test(line.value)
    if (!isPointer) {
      // GEDCOM 7 escapes only a leading @ in each line string. Earlier versions
      // use @@ for literal @ throughout the line value.
      if (version.startsWith('7.')) {
        if (line.value.startsWith('@@')) line.value = line.value.slice(1)
      } else if (line.value.includes('@@')) line.value = line.value.replace(/@@/g, '@')
    }
    line.children.forEach(unescape)
  }
  roots.forEach(unescape)
  const notes = new Map(roots.filter((r) => r.tag === 'SNOTE' || (r.tag === 'NOTE' && r.xref)).map((r) => [r.xref!, longText(r)]))
  // The archive a source is kept in travels with its title: Gramps and webtrees put it in a REPO record.
  const repos = new Map(roots.filter((r) => r.tag === 'REPO' && r.xref).map((r) => [r.xref!, val(r, 'NAME')]))
  const sourceTitles = new Map(roots.filter((r) => r.tag === 'SOUR' && r.xref).map((r) => {
    const title = val(r, 'TITL') || val(r, 'ABBR')
    const repo = repos.get(val(r, 'REPO')) || ''
    return [r.xref!, repo && title && !title.includes(repo) ? `${title} (${repo})` : title || repo]
  }))
  // A file is named inside the person (OBJE with FILE) or in a record of its own that the person points to.
  const objects = new Map(roots.filter((r) => r.tag === 'OBJE' && r.xref).map((r) => [r.xref!, r]))
  const mediaOf = (r: GedLine) => r.children.filter((c) => c.tag === 'OBJE').flatMap((c) => {
    const o = c.value.startsWith('@') ? objects.get(c.value) : c
    if (!o) return []
    const files = o.children.filter((x) => x.tag === 'FILE')
    const title = val(o, 'TITL') || files.map((f) => val(f, 'TITL')).find(Boolean) || ''
    return files.map((f) => ({ file: longText(f), title })).filter((m) => m.file)
  })
  const noteOf = (c: GedLine) => (c.value.startsWith('@') ? notes.get(c.value) ?? '' : longText(c))

  // Adoption is written on the child: 1 ADOP / 2 FAMC @F1@, or 1 FAMC / 2 PEDI adopted.
  const adopted = new Set<string>()
  const foster = new Set<string>()
  const step = new Set<string>()
  const persons = roots.filter((r) => r.tag === 'INDI').map((r): ImportedPerson => {
    const name = child(r, 'NAME')
    const nm = name?.value.match(/^([^/]*)(?:\/([^/]*)\/)?/) ?? []
    const [given, patronymic] = splitPatronymic(val(name, 'GIVN') || (nm[1] ?? '').trim())
    const surn = val(name, 'SURN') || (nm[2] ?? '').trim()
    const birt = child(r, 'BIRT'), deat = child(r, 'DEAT')
    const names = r.children.filter((c) => c.tag === 'NAME').map((c) => ({ line: c, type: val(c, 'TYPE').toLowerCase(), surn: val(c, 'SURN') || c.value.match(/\/([^/]*)\//)?.[1] || '' }))
    const married = names.slice(1).find((n) => n.type === 'married' || n.type === 'maiden' || n.type === 'birth')
    // Gramps writes the married surname as _MARNM under the main name, which then holds the one from birth.
    const marnm = val(name, '_MARNM').trim()
    const others = names.slice(1).filter((n) => n !== married).map((n) => n.line.value.replace(/\//g, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    for (const c of r.children) {
      if (c.tag === 'ADOP') { const f = val(c, 'FAMC'); if (f) adopted.add(`${r.xref}|${f}`) }
      if (c.tag !== 'FAMC') continue
      // GEDCOM 7.0 has no value for a step family: OTHER with the word under PHRASE.
      const pedi = val(c, 'PEDI').toLowerCase()
      const kind = pedi === 'other' ? val(child(c, 'PEDI'), 'PHRASE').toLowerCase() : pedi
      if (kind === 'adopted') adopted.add(`${r.xref}|${c.value}`)
      if (kind === 'foster') foster.add(`${r.xref}|${c.value}`)
      if (kind === 'step') step.add(`${r.xref}|${c.value}`)
    }
    const sex = val(r, 'SEX').toUpperCase()
    return {
      xref: r.xref ?? '',
      givenName: given,
      surname: marnm && marnm !== surn ? marnm : surn,
      maidenName: marnm && marnm !== surn ? surn : married && married.type !== 'married' && married.surn !== surn ? married.surn : '',
      patronymic,
      otherNames: [val(name, 'NICK'), ...others].filter(Boolean).join(', '),
      sex: sex === 'M' ? 'M' : sex === 'F' ? 'F' : 'U',
      birthDate: readGedDate(birt),
      birthPlace: val(birt, 'PLAC'),
      deathDate: readGedDate(deat),
      deathPlace: val(deat, 'PLAC'),
      // A burial or a cremation says the person died, whether or not the file has a death record.
      dead: !!deat || !!child(r, 'BURI') || !!child(r, 'CREM'),
      keepPrivate: /^(confidential|privacy)$/i.test(val(r, 'RESN')),
      noChildren: val(r, 'NCHI').trim() === '0',
      neverMarried: val(r, 'NMR').trim() === '0',
      quality: bestQuality(r),
      media: mediaOf(r),
      markers: r.children.filter((c) => c.tag === MARKER_TAG).map((c): ImportedMarker => {
        const certainty = val(c, '_CERT'), visibility = val(c, '_VIS')
        return {
          kind: val(c, 'TYPE'), label: c.value.trim(), note: c.children.filter((x) => x.tag === 'NOTE').map(noteOf).filter(Boolean).join('\n'),
          ...readGedPeriod(val(c, 'DATE')), source: sourceTitles.get(val(c, 'SOUR')) ?? val(c, 'SOUR'),
          ...(certainty === 'documented' || certainty === 'family' || certainty === 'assumed' ? { certainty } : {}),
          ...(visibility === 'readers' || visibility === 'editors' ? { visibility } : {}),
        }
      }).filter((m) => m.kind || m.label),
      ties: r.children.filter((c) => c.tag === TIE_TAG).map((c): ImportedTie => {
        const certainty = val(c, '_CERT'), visibility = val(c, '_VIS'), dir = val(c, '_DIR').toLowerCase()
        return {
          kind: val(c, 'TYPE'), label: c.value.trim(), with: val(c, '_WITH').trim(), note: c.children.filter((x) => x.tag === 'NOTE').map(noteOf).filter(Boolean).join('\n'),
          ...readGedPeriod(val(c, 'DATE')), source: sourceTitles.get(val(c, 'SOUR')) ?? val(c, 'SOUR'),
          ...(dir === 'forward' || dir === 'mutual' || dir === 'backward' ? { direction: dir } : {}),
          ...(certainty === 'documented' || certainty === 'family' || certainty === 'assumed' ? { certainty } : {}),
          ...(visibility === 'readers' || visibility === 'editors' ? { visibility } : {}),
        }
      }).filter((t) => (t.kind || t.label) && t.with),
      notes: r.children.filter((c) => (c.tag === 'NOTE' || c.tag === 'SNOTE') && !child(c, '_KEPT')).map(noteOf).filter(Boolean),
      facts: r.children
        .filter((c) => c.tag === 'EVEN' || c.tag in FACT_TAGS)
        .map((c) => {
          const source = c.children.find((x) => x.tag === 'SOUR')
          const note = [longText(c), ...c.children.filter((x) => x.tag === 'NOTE' || x.tag === 'SNOTE').map(noteOf)].filter(Boolean).join('\n')
          // GEDCOM 7 names those present at an event under it: godparents at a baptism, witnesses at a wedding.
          const people = c.children.filter((x) => x.tag === 'ASSO').map((x) => ({ personId: x.value.startsWith('@') ? x.value : null, name: x.value.startsWith('@') ? '' : x.value, role: roleWord(val(child(x, 'ROLE'), 'PHRASE') || val(x, 'ROLE') || val(x, 'RELA'), lang) }))
          return { kind: val(c, 'TYPE') || word(lang, FACT_TAGS[c.tag]) || translate(lang, 'Event'), date: readGedDate(c), place: val(c, 'PLAC'), note, source: source ? sourceTitles.get(source.value) ?? longText(source) : '', ...(people.length ? { people } : {}) }
        }),
      // Citations on an event stay with its fact; the rest are about the person.
      sources: uniqueSources([...r.children, ...r.children.filter((c) => c.tag !== 'EVEN' && !(c.tag in FACT_TAGS)).flatMap((c) => c.children)].filter((c) => c.tag === 'SOUR').map((c) => ({ title: sourceTitles.get(c.value) ?? longText(c), ...pageOf(val(c, 'PAGE'), lang), url: val(c, 'WWW') || val(c, 'NOTE') })).filter((s) => s.title)),
    }
  })

  // ASSO names someone else in the file: read once everyone has a name.
  const named = new Map(persons.map((p) => [p.xref, [p.givenName, p.patronymic, p.surname].filter(Boolean).join(' ')]))
  // By position, not by id: a file may repeat an id or leave it out.
  for (const [i, r] of roots.filter((x) => x.tag === 'INDI').entries()) {
    const person = persons[i]
    for (const a of r.children.filter((c) => c.tag === 'ASSO')) {
      const rela = val(a, 'RELA') || val(a, 'ROLE')
      const kind = roleWord(rela, lang)
      const who = named.get(a.value)
      if (who) person.facts.push({ kind, date: '', place: '', note: who })
    }
    // A participant who is in the file keeps the name it has there, until the import links the card.
    for (const f of person.facts) for (const x of f.people ?? []) if (x.personId) x.name = named.get(x.personId) ?? ''
  }

  const records = roots.filter((r) => r.tag === 'INDI')
  const person = new Map(records.map((r, i) => [r, persons[i]]))
  const kept = keptLines(roots, (r) => { const p = person.get(r)!; return presumedLiving(yearOf(p.birthDate), { date: p.deathDate, dead: p.dead }) })
  for (const r of records) {
    // What this app wrote out as kept lines comes back as kept lines.
    const lines = [...r.children.filter((c) => c.tag === 'NOTE' && child(c, '_KEPT')).flatMap((c) => noteOf(c).split('\n')), ...(kept.get(r) ?? [])]
    if (lines.length) person.get(r)!.kept = lines
  }

  const families = roots.filter((r) => r.tag === 'FAM').map((r) => {
    const marr = child(r, 'MARR')
    // GEDCOM has DIV for a divorce and nothing for a separation: programs write an EVEN with a TYPE.
    const sep = r.children.find((c) => c.tag === 'EVEN' && SEPARATED.test(val(c, 'TYPE')))
    return {
      husb: child(r, 'HUSB')?.value,
      wife: child(r, 'WIFE')?.value,
      children: r.children.filter((c) => c.tag === 'CHIL').map((c) => ({ xref: c.value, adopted: adopted.has(`${c.value}|${r.xref}`), ...(foster.has(`${c.value}|${r.xref}`) ? { foster: true } : {}), ...(step.has(`${c.value}|${r.xref}`) ? { step: true } : {}) })),
      date: readGedDate(marr),
      end: child(r, 'DIV') ? readGedDate(child(r, 'DIV')) || '?' : sep ? readGedDate(sep) || '?' : '',
      ...(sep && !child(r, 'DIV') ? { endKind: 'separated' as const } : {}),
      place: val(marr, 'PLAC'),
      // No MARR record says nothing about the union, so it never implies a civil one.
      kind: (/civil|граждан/i.test(val(marr, 'TYPE')) ? 'civil' : 'marriage') as 'marriage' | 'civil',
      hasEvent: !!marr,
    }
  })
  return { version, persons, families, places: readPoints(roots) }
}

/**
 * The points a file gives places. Beside an event, under the PLAC line (GEDCOM 5.5.1 and 7; MacFamilyTree, Gramps);
 * or in a record of its own: _PLAC (RootsMagic, Reunion), _PLAC_DEFN (Legacy, Family Historian) and _LOC (webtrees).
 */
function readPoints(roots: GedLine[]): Imported['places'] {
  const points = new Map<string, Imported['places'][number]>()
  const pointOf = (l: GedLine) => { const mp = child(l, 'MAP'); return mp ? gedCoord(val(mp, 'LATI'), val(mp, 'LONG')) : null }
  const add = (text: string, point: { lat: number; lon: number } | null) => {
    const name = text.trim(), key = name.toLowerCase()
    if (point && name && !points.has(key)) points.set(key, { text: name, ...point })
  }
  const inEvents = (l: GedLine) => {
    for (const c of l.children) {
      if (c.tag === 'PLAC') add(longText(c), pointOf(c))
      inEvents(c)
    }
  }
  for (const r of roots) {
    if (r.tag === 'INDI' || r.tag === 'FAM') inEvents(r)
    else if (r.tag === '_PLAC') add(r.value, pointOf(r))
    else if (r.tag === '_PLAC_DEFN') add(val(r, 'PLAC'), pointOf(r))
    else if (r.tag === '_LOC') add(val(r, 'NAME'), pointOf(r))
  }
  return [...points.values()]
}

/** Families with no parent in the file and children who still need a link: the import adds one card "?" so they stay siblings. */
export const placeholders = (g: Imported): number => standInFamilies(g).length
export function standInFamilies(g: Imported) {
  const known = new Set(g.persons.map((p) => p.xref))
  return g.families.filter((f) => !(f.husb && known.has(f.husb)) && !(f.wife && known.has(f.wife)) && f.children.length > 1)
}
