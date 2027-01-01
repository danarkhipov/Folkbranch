// The lines of a GEDCOM file as a tree of records, and the tags this app knows. Pure: the importer, the writer and the
// "what will not come across" list all stand on it.

/** Facts that have their own GEDCOM tag. Any other kind travels as EVEN with a TYPE. */
export const FACT_TAGS: Record<string, [string, string]> = {
  OCCU: ['Профессия', 'Occupation'], RESI: ['Место жительства', 'Residence'], EDUC: ['Образование', 'Education'], RELI: ['Вероисповедание', 'Religion'],
  NATI: ['Национальность', 'Nationality'], TITL: ['Титул', 'Title'], CHR: ['Крещение', 'Christening'], BURI: ['Погребение', 'Burial'], CENS: ['Перепись', 'Census'],
  EMIG: ['Эмиграция', 'Emigration'], IMMI: ['Иммиграция', 'Immigration'], NATU: ['Подданство', 'Naturalization'],
  // Gramps and webtrees write these too. Read only: on the way out the first tag above with the same name wins.
  BAPM: ['Крещение', 'Baptism'], CONF: ['Конфирмация', 'Confirmation'], ORDN: ['Рукоположение', 'Ordination'], GRAD: ['Окончание учёбы', 'Graduation'],
  CAST: ['Сословие', 'Caste'], DSCR: ['Внешность', 'Physical description'],
  RETI: ['Выход на пенсию', 'Retirement'], CREM: ['Кремация', 'Cremation'], WILL: ['Завещание', 'Will'], PROB: ['Наследство', 'Probate'],
}

/** Folkbranch's own tag for a genogram marker on a person. Other programs keep or skip it; see docs/AI_AND_FORMATS.md. */
export const MARKER_TAG = '_GENOGRAM'
/** Folkbranch's own tag for a relationship line from this person to another one (_WITH), with its kind under TYPE. */
export const TIE_TAG = '_GENOTIE'

export interface GedLine { level: number; xref?: string; tag: string; value: string; children: GedLine[] }

/** GEDCOM allows levels 0 to 99; a line claiming more is junk, and following it would blow the stack. */
const MAX_LEVEL = 99

export function parseLines(text: string): GedLine[] {
  const roots: GedLine[] = []
  const stack: GedLine[] = []
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const m = raw.match(/^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?: (.*))?$/)
    if (!m || +m[1] > MAX_LEVEL) continue
    const line: GedLine = { level: +m[1], xref: m[2], tag: m[3].toUpperCase(), value: m[4] ?? '', children: [] }
    stack.length = line.level
    if (line.level === 0) roots.push(line)
    else stack[line.level - 1]?.children.push(line)
    stack[line.level] = line
  }
  return roots
}

export const child = (l: GedLine, tag: string) => l.children.find((c) => c.tag === tag)

/** A text value together with its continuation lines. */
export function longText(l: GedLine) {
  let out = l.value
  for (const c of l.children) {
    if (c.tag === 'CONT') out += '\n' + c.value
    if (c.tag === 'CONC') out += c.value
  }
  return out.trim()
}

/** The text of a tag with its CONT and CONC lines: a long value is written over several lines, and each of them counts. */
export const val = (l: GedLine | undefined, tag: string) => { const c = l && child(l, tag); return (c && longText(c)) || '' }
