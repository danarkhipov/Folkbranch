// GEDCOM 5.5.1 and 7.0 written: the records of a graph, then the text of the file.
import type { Fact, Graph, Lang, Marker, ParentKind, Person, Place, Tie } from './types'
import { catalogueMarker } from './genogram'
import { tieDef } from './genogram-ties'
import { findPlace, onMap } from './places'
import { translatePair, translate } from './i18n'
import { factWords } from './fact-kinds'
import { gedDateLines, toGedDate } from './gedcom-dates'
import { isPrivate } from './life'
import { gedFamilies } from './gedcom-families'
import { FACT_TAGS, MARKER_TAG, TIE_TAG } from './gedcom-lines'

/** GEDCOM writes a point as a hemisphere letter and an absolute value: N55.7558, W0.73585. */
const coordText = (v: number, pos: string, neg: string) => `${v < 0 ? neg : pos}${Math.abs(v).toFixed(6).replace(/\.?0+$/, '')}`

/** A place as written. When it has a point on the map, the point follows under it as MAP (GEDCOM 5.5.1 and 7 layout). */
function placeLines(level: number, text: string, placeId: string | null | undefined, places?: Place[]) {
  const lines = [`${level} PLAC ${text}`]
  const place = places ? findPlace(text, places, placeId) : null
  if (onMap(place)) lines.push(`${level + 1} MAP`, `${level + 2} LATI ${coordText(place.lat, 'N', 'S')}`, `${level + 2} LONG ${coordText(place.lon, 'E', 'W')}`)
  return lines
}

/** The tags that describe a time of a life rather than an event in it: GEDCOM writes their span as FROM … TO. */
const PERIODS = new Set(['OCCU', 'RESI', 'EDUC', 'RELI', 'NATI', 'TITL', 'CAST', 'DSCR'])

function factLines(f: Fact, lang: Lang, version: '5.5.1' | '7.0', xrefOf: (id: string) => string | undefined, places?: Place[]) {
  // A Spanish or Catalan archive keeps the kind in its own words ("Censo"), as its import wrote it.
  const tag = Object.entries(FACT_TAGS).find(([, names]) => names.includes(f.kind) || translatePair(lang, ...names) === f.kind)?.[0]
  // GEDCOM has no place for a unit or a godparent without a card here, so they ride in the note, as words.
  const note = factWords(f).split('\n')
  const lines = [`1 ${tag ?? 'EVEN'}${note[0] ? ` ${note[0]}` : ''}`]
  note.slice(1).forEach((l) => lines.push(`2 CONT ${l}`))
  if (!tag && f.kind) lines.push(`2 TYPE ${f.kind}`)
  // A residence, a job or a fact of the archive's own lasts from one date to another; an event happened between them.
  if (f.date) lines.push(...gedDateLines(2, f.date, lang, version, !tag || PERIODS.has(tag)))
  if (f.place) lines.push(...placeLines(2, f.place, f.placeId, places))
  if (f.source) lines.push(...textLines(2, 'SOUR', f.source))
  for (const x of f.people ?? []) if (x.personId && xrefOf(x.personId)) lines.push(`2 ASSO ${xrefOf(x.personId)}`, `3 ROLE OTHER`, `4 PHRASE ${x.role}`)
  return lines
}

/**
 * A genogram marker: the label as words for any program, the kind's id under TYPE so Folkbranch reads it back as the same
 * marker, then dates, a note, a source, how sure it is and who may see it.
 */
function markerLines(m: Marker, label: string, lang: Lang) {
  const lines = [...textLines(1, MARKER_TAG, label), `2 TYPE ${m.kind}`]
  const from = m.from?.trim(), to = m.to?.trim()
  if (from || to) lines.push(`2 DATE ${[from && `FROM ${toGedDate(from, lang)}`, to && `TO ${toGedDate(to, lang)}`].filter(Boolean).join(' ')}`)
  if (m.note) lines.push(...textLines(2, 'NOTE', m.note))
  if (m.source) lines.push(...textLines(2, 'SOUR', m.source))
  if (m.certainty) lines.push(`2 _CERT ${m.certainty}`)
  if (m.visibility) lines.push(`2 _VIS ${m.visibility}`)
  return lines
}

/**
 * A relationship line, on the record of the person it runs from: the kind's name as words, its id under TYPE, the other
 * person's record under _WITH and which way it runs under _DIR, then what a marker has.
 */
function tieLines(t: Tie, label: string, withRef: string, lang: Lang) {
  const lines = [...textLines(1, TIE_TAG, label), `2 TYPE ${t.kind}`, `2 _WITH ${withRef}`, `2 _DIR ${t.direction === 'forward' ? 'FORWARD' : 'MUTUAL'}`]
  const from = t.from?.trim(), to = t.to?.trim()
  if (from || to) lines.push(`2 DATE ${[from && `FROM ${toGedDate(from, lang)}`, to && `TO ${toGedDate(to, lang)}`].filter(Boolean).join(' ')}`)
  if (t.note) lines.push(...textLines(2, 'NOTE', t.note))
  if (t.source) lines.push(...textLines(2, 'SOUR', t.source))
  if (t.certainty) lines.push(`2 _CERT ${t.certainty}`)
  if (t.visibility) lines.push(`2 _VIS ${t.visibility}`)
  return lines
}

/** `lang` is the archive's: a Spanish or Catalan one has its own words for dates and kinds of fact. */
export function writeGedcom(graph: Graph, opts: { hideLiving: boolean; source: string; version?: '5.5.1' | '7.0'; pageWord?: string; lang?: Lang; places?: Place[]; markerLabel?: (kind: string) => string; tieLabel?: (kind: string) => string; notes?: Map<string, string[]>; kept?: Map<string, string[]> }): string {
  const lang = opts.lang ?? 'ru'
  const version = opts.version ?? '5.5.1'
  const out = ['0 HEAD', `1 SOUR ${opts.source}`, '1 GEDC', `2 VERS ${version}`]
  if (version === '5.5.1') out.push('2 FORM LINEAGE-LINKED', '1 CHAR UTF-8')
  else out.push('1 SCHMA', '2 TAG _GENOGRAM https://folkbranch.com/terms/gedcom/GENOGRAM', '2 TAG _GENOTIE https://folkbranch.com/terms/gedcom/GENOTIE', '2 TAG _WITH https://folkbranch.com/terms/gedcom/WITH', '2 TAG _DIR https://folkbranch.com/terms/gedcom/DIR', '2 TAG _CERT https://folkbranch.com/terms/gedcom/CERT', '2 TAG _VIS https://folkbranch.com/terms/gedcom/VIS', ...(opts.kept?.size ? ['2 TAG _KEPT https://folkbranch.com/terms/gedcom/KEPT'] : []))
  out.push('1 SUBM @U1@', '0 @U1@ SUBM', '1 NAME Folkbranch')
  const hide = (p: Person) => opts.hideLiving && isPrivate(p)
  const xref = new Map(graph.persons.map((p, i) => [p.id, `@I${i + 1}@`]))
  const people = new Map(graph.persons.map((p) => [p.id, p]))
  // GEDCOM 5.5.1 has no word for a step family, and 7.0 says OTHER: this app reads both back.
  const pedigree = (kind: ParentKind) => (kind === 'birth' ? [] : kind === 'step' && version === '7.0' ? ['2 PEDI OTHER', '3 PHRASE step'] : [`2 PEDI ${kind}`])
  const { families, linesOf } = gedFamilies(graph, pedigree)
  const famRef = (i: number) => `@F${i + 1}@`
  const sexOf = new Map(graph.persons.map((p) => [p.id, p.sex]))
  const tiesFrom = new Map<string, Tie[]>()
  for (const t of graph.ties ?? []) tiesFrom.set(t.aId, [...(tiesFrom.get(t.aId) ?? []), t])
  for (const p of graph.persons) {
    out.push(`0 ${xref.get(p.id)} INDI`)
    if (hide(p)) {
      out.push('1 NAME Living //', '1 SEX U')
    } else {
      const given = [p.givenName, p.patronymic].filter(Boolean).join(' ')
      out.push(`1 NAME ${given} /${p.surname}/`)
      if (given) out.push(`2 GIVN ${given}`)
      if (p.surname) out.push(`2 SURN ${p.surname}`)
      if (p.otherNames) out.push(`2 NICK ${p.otherNames}`)
      if (p.maidenName) out.push(`1 NAME ${given} /${p.maidenName}/`, '2 TYPE maiden')
      out.push(`1 SEX ${p.sex}`)
      // Read back by Folkbranch, Gramps and webtrees as kept from outsiders.
      if (p.keepPrivate) out.push('1 RESN confidential')
      if (p.noChildren) out.push('1 NCHI 0')
      if (p.neverMarried) out.push('1 NMR 0')
      if (p.birthDate || p.birthPlace) {
        out.push('1 BIRT')
        if (p.birthDate) out.push(...gedDateLines(2, p.birthDate, lang, version))
        if (p.birthPlace) out.push(...placeLines(2, p.birthPlace, p.birthPlaceId, opts.places))
      }
      if (!p.living) {
        out.push(p.deathDate || p.deathPlace ? '1 DEAT' : '1 DEAT Y')
        if (p.deathDate) out.push(...gedDateLines(2, p.deathDate, lang, version))
        if (p.deathPlace) out.push(...placeLines(2, p.deathPlace, p.deathPlaceId, opts.places))
      }
      // Someone hidden who was there is left out whole: neither a link to their record nor their name and role in the note.
      const there = (id: string | null) => { const q = id ? people.get(id) : undefined; return !q || !hide(q) }
      for (const f of p.facts) out.push(...factLines(f.people ? { ...f, people: f.people.filter((x) => there(x.personId)) } : f, lang, version, (id) => xref.get(id), opts.places))
      const markerLabel = opts.markerLabel ?? ((kind: string) => { const c = catalogueMarker(kind); return c ? translate(lang, c.label) : kind })
      for (const m of p.markers ?? []) out.push(...markerLines(m, markerLabel(m.kind), lang))
      // Only between two people the file names: a line to someone hidden or left out would say they exist.
      const tieLabel = opts.tieLabel ?? ((kind: string) => { const d = tieDef(kind); return d ? translate(lang, d.label) : kind })
      for (const t of tiesFrom.get(p.id) ?? []) {
        const other = people.get(t.bId)
        if (other && !hide(other)) out.push(...tieLines(t, tieLabel(t.kind), xref.get(other.id)!, lang))
      }
      for (const s of p.sources) {
        out.push(...textLines(1, 'SOUR', s.title))
        const page = [s.ref, s.page && `${opts.pageWord ?? 'л.'} ${s.page}`].filter(Boolean).join(', ')
        if (page) out.push(...textLines(2, 'PAGE', page))
        if (s.url) out.push(...textLines(2, 'NOTE', s.url))
      }
      // The pages about the person, as words: never with the living hidden, since a text may name any of them.
      if (!opts.hideLiving) {
        const note = (text: string) => (version === '7.0' ? textLines : legacyTextLines)(1, 'NOTE', text)
        for (const text of opts.notes?.get(p.id) ?? []) out.push(...note(text))
        // Lines kept for the editors are marked, so that this app reads them back as such and not as a biography.
        for (const text of opts.kept?.get(p.id) ?? []) out.push(...note(text), '2 _KEPT Y')
      }
    }
    out.push(...(linesOf.get(p.id) ?? []))
  }
  families.forEach((f, i) => {
    out.push(`0 ${famRef(i)} FAM`)
    const parents = [f.a, f.b].filter(Boolean) as string[]
    // A mother alone is a WIFE, not a HUSB.
    const husb = parents.find((x) => sexOf.get(x) === 'M') ?? (parents.length > 1 || sexOf.get(parents[0]) !== 'F' ? parents[0] : undefined)
    const wife = parents.find((x) => x !== husb)
    if (husb) out.push(`1 HUSB ${xref.get(husb)}`)
    if (wife) out.push(`1 WIFE ${xref.get(wife)}`)
    f.children.forEach((c) => out.push(`1 CHIL ${xref.get(c.id)}`))
    // When a spouse is left out, so are the dates and place of the union: they would date the living person's life.
    const quiet = parents.some((x) => { const q = people.get(x); return !!q && hide(q) })
    if (f.kind === 'marriage' || f.kind === 'civil') {
      out.push('1 MARR')
      if (f.kind === 'civil') out.push('2 TYPE Civil union')
      // With a spouse hidden the union stays, with nothing about it.
      if (!quiet && f.start) out.push(...gedDateLines(2, f.start, lang, version))
      if (!quiet && f.place) out.push(...placeLines(2, f.place, f.placeId, opts.places))
    }
    if (f.endKind === 'separated') {
      out.push('1 EVEN', '2 TYPE Separation')
      if (!quiet && f.end && f.end !== '?') out.push(...gedDateLines(2, f.end, lang, version))
    } else if (f.end && f.endKind !== 'widowed') {
      out.push('1 DIV')
      if (!quiet && f.end !== '?') out.push(...gedDateLines(2, f.end, lang, version))
    }
  })
  out.push('0 TRLR')
  return finishGedcom(out, version)
}

/** A tag with a text that may run over several lines. */
export function textLines(level: number, tag: string, text: string) {
  const [first, ...rest] = text.split('\n')
  return [`${level} ${tag} ${first}`, ...rest.map((l) => `${level + 1} CONT ${l}`)]
}

/** GEDCOM 5.5.1 caps physical lines at 255 characters; CONC keeps long title text intact. */
export function legacyTextLines(level: number, tag: string, text: string) {
  const out: string[] = []
  const chunk = (parts: string[], limit: number) => {
    let used = 0, value = ''
    while (parts.length) {
      const next = parts[0], width = next === '@' ? 2 : 1
      if (used + width > limit) break
      value += parts.shift()!
      used += width
    }
    return value
  }
  for (const line of textLines(level, tag, text)) {
    const match = line.match(/^(\d+) ([A-Z_][A-Z0-9_]*) (.*)$/)
    const encodedLength = match ? Array.from(line).length + (match[3].match(/@/g)?.length ?? 0) : 0
    if (!match || encodedLength <= 255) { out.push(line); continue }
    const lineLevel = Number(match[1]), lineTag = match[2]
    const parts = Array.from(match[3])
    const firstLimit = 255 - Array.from(`${lineLevel} ${lineTag} `).length
    out.push(`${lineLevel} ${lineTag} ${chunk(parts, firstLimit)}`)
    const continuationLevel = ['CONT', 'CONC'].includes(lineTag) ? lineLevel : lineLevel + 1
    const prefix = `${continuationLevel} CONC `
    const size = 255 - Array.from(prefix).length
    while (parts.length) out.push(`${prefix}${chunk(parts, size)}`)
  }
  return out
}

/** Finalize GEDCOM citations and escaped text for the selected standard. */
export function finishGedcom(out: string[], version: '5.5.1' | '7.0'): string {
  if (version === '7.0' || out.some((line) => /^\d+ SOUR /.test(line))) {
    // GEDCOM 7 citations point to source records. In 5.5.1, use the same form for
    // multiline titles because CONT is not legal under the legacy inline citation.
    const records = new Map<string, string>()
    let record = ''
    for (let i = 0; i < out.length; i++) {
      if (out[i].startsWith('0 ')) record = out[i]
      const match = out[i].match(/^(\d+) SOUR (.*)$/)
      if (!match || record === '0 HEAD') continue
      const continuation = out[i + 1]?.startsWith(`${Number(match[1]) + 1} CONT `)
      const maxLine = 255 - `${match[1]} SOUR `.length
      const escapedLength = Array.from(match[2]).length + (match[2].match(/@/g)?.length ?? 0)
      if (version !== '7.0' && !continuation && escapedLength <= maxLine && !/^@[^@]+@$/.test(match[2])) continue
      const level = Number(match[1]), parts = [match[2]]
      while (out[i + 1]?.startsWith(`${level + 1} CONT `)) parts.push(out.splice(i + 1, 1)[0].slice(`${level + 1} CONT `.length))
      const title = parts.join('\n')
      if (!records.has(title)) records.set(title, `@S${records.size + 1}@`)
      out[i] = `${level} SOUR ${records.get(title)}`
    }
    const trailer = out.pop()!
    for (const [title, ref] of records) out.push(`0 ${ref} SOUR`, ...(version === '7.0' ? textLines(1, 'TITL', title) : legacyTextLines(1, 'TITL', title)))
    out.push(trailer)
  }
  if (version === '7.0') {
    const pointers = new Set(['FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'ASSO', '_WITH', 'SOUR', 'SUBM'])
    const escaped = out.map((line) => {
      const m = line.match(/^(\d+)(?: (@[^@]+@))? ([A-Z_][A-Z0-9_]*)(?: (.*))?$/)
      if (!m || !m[4] || (pointers.has(m[3]) && /^@[^@]+@$/.test(m[4])) || !m[4].startsWith('@')) return line
      return `${m[1]}${m[2] ? ` ${m[2]}` : ''} ${m[3]} @${m[4]}`
    }).join('\n') + '\n'
    return `\uFEFF${escaped}`
  }
  const pointers = new Set(['FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'ASSO', 'SOUR', 'SUBM', '_WITH'])
  return out.map((line) => {
    const m = line.match(/^(\d+)(?: (@[^@]+@))? ([A-Z_][A-Z0-9_]*)(?: (.*))?$/)
    if (!m || !m[4] || (pointers.has(m[3]) && /^@[^@]+@$/.test(m[4]))) return line
    // A calendar in a date ("@#DJULIAN@") is an escape of the standard, not an "@" of the text: it stays single.
    const value = m[3] === 'DATE' ? m[4].split(/(@#D[A-Z ]+@)/).map((part, i) => (i % 2 ? part : part.replace(/@/g, '@@'))).join('') : m[4].replace(/@/g, '@@')
    return `${m[1]}${m[2] ? ` ${m[2]}` : ''} ${m[3]} ${value}`
  }).join('\n') + '\n'
}
