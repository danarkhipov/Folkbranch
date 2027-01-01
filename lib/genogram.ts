// Genogram markers: what a person was in the family's life beyond dates and places. A financial provider, a
// matriarch, a war, a cut-off, an illness that runs in the family. The catalogue (lib/genogram-catalogue.ts) is the
// app's own; an archive adds kinds of its own and hides catalogue ones it does not want (table `marker_kinds`,
// lib/ops/genogram.ts).
//
// Catalogue labels and descriptions are English phrases, the keys of the interface's tables. An archive's own kinds
// keep the words their editor typed. Pure: no database, no React. Shared by the server (privacy, GEDCOM, history)
// and the browser (the card, the picker, the chart).
import { MARKER_CATEGORIES, MARKER_COLORS, MARKER_PALETTE, MARKERS, type MarkerColor } from './genogram-catalogue'
import { isImageIcon } from './marker-image'
import { DASH, formatDate, type DateStyle } from './dates-format'
import { pageDateStyle, type Marker } from './types'

export { MARKER_CATEGORIES, MARKER_COLORS, MARKER_PALETTE, MARKERS, OWN_ICONS, type MarkerCategory, type MarkerColor, type MarkerDef } from './genogram-catalogue'

/** The archive's own kinds: `custom:` and an id, so they never meet a catalogue id. */
export const OWN_PREFIX = 'custom:'
/** The settings key for the owner's choice to offer markers of sexuality and gender identity. */
export const IDENTITY_SETTING = 'genogramIdentity'
/** The category the archive's own kinds go in when none is chosen. */
export const OWN_CATEGORY = 'custom'
export const OWN_COLOR: MarkerColor = 'graphite'

/** One kind as the picker, the card and the chart show it: the catalogue's, or the archive's own. */
export interface MarkerKind {
  id: string
  /** From the catalogue: its label and description are phrases to translate. */
  builtin: boolean
  label: string
  description: string
  /** A catalogue category id, `custom`, or the name of a category of the archive's own. */
  category: string
  color: MarkerColor
  /**
   * What is drawn: a Lucide icon name, or the icon an editor uploaded, as a data URL (it wins over the name).
   * components/genogram-icons.tsx draws either, so every badge, chip, legend and tip shows the upload.
   */
  icon: string
  /** The Lucide icon name the kind keeps, under an upload too: what the settings' icon picker shows chosen. */
  iconName: string
  glyph: string
  sensitive: boolean
  sensitiveWhileLiving: boolean
  /** Sexuality and gender identity: offered only when the owner has turned them on. */
  optIn: boolean
  /** Never shown to readers or view links, whatever the card says. */
  editorsOnly: boolean
  /** Left out of the picker; cards that have it keep it. */
  hidden: boolean
  position: number
}

/** A row of `marker_kinds` as the API returns it. Catalogue rows (builtin) carry only `hidden`. */
export interface MarkerKindRow {
  id: string
  builtin: boolean
  label: string
  description: string
  category: string
  color: string
  icon: string
  /** An uploaded icon as a data URL (lib/marker-image.ts), or null. */
  image: string | null
  sensitive: boolean
  hidden: boolean
  position: number
}

const BY_ID = new Map(MARKERS.map((m) => [m.id, m]))
const CATEGORY = new Map(MARKER_CATEGORIES.map((c) => [c.id, c]))
export const catalogueMarker = (id: string) => BY_ID.get(id)
export const catalogueCategory = (id: string) => CATEGORY.get(id)
export const isColor = (c: string): c is MarkerColor => (MARKER_COLORS as readonly string[]).includes(c)
export const colorOf = (c: MarkerColor) => MARKER_PALETTE[c].light

/** Whether the archive's own kinds in this category are for editors alone, as the category's description says. */
export const editorsOnlyCategory = (category: string) => !!CATEGORY.get(category)?.editorsOnly
/** Whether the archive's own kinds in this category are hidden from readers whatever their own switch says. */
export const sensitiveCategory = (category: string) => !!CATEGORY.get(category)?.sensitive || editorsOnlyCategory(category)
/** Whether a kind of the archive's own is kept from readers unless a card opens it: by its switch or its category. */
export const sensitiveOwnKind = (r: { sensitive: boolean; category: string }) => r.sensitive || sensitiveCategory(r.category)

/** The catalogue with the archive's changes: catalogue kinds first, in catalogue order, then the archive's own in its order. */
export function markerKinds(rows: MarkerKindRow[]): MarkerKind[] {
  const hiddenBuiltin = new Set(rows.filter((r) => r.builtin && r.hidden).map((r) => r.id))
  const builtin = MARKERS.map((m, i): MarkerKind => ({
    id: m.id, builtin: true, label: m.label, description: m.description, category: m.category, icon: m.icon, iconName: m.icon, glyph: m.glyph,
    color: CATEGORY.get(m.category)?.color ?? OWN_COLOR, sensitive: !!m.sensitive, sensitiveWhileLiving: !!m.sensitiveWhileLiving, optIn: !!m.optIn, editorsOnly: !!m.editorsOnly,
    hidden: hiddenBuiltin.has(m.id), position: i,
  }))
  const own = rows.filter((r) => !r.builtin).sort((a, b) => a.position - b.position).map((r): MarkerKind => ({
    id: r.id, builtin: false, label: r.label, description: r.description, category: r.category || OWN_CATEGORY, icon: isImageIcon(r.image) ? r.image : r.icon, iconName: r.icon, glyph: '•',
    color: isColor(r.color) ? r.color : CATEGORY.get(r.category)?.color ?? OWN_COLOR, sensitive: sensitiveOwnKind(r), sensitiveWhileLiving: false, optIn: false, editorsOnly: editorsOnlyCategory(r.category),
    hidden: r.hidden, position: MARKERS.length + r.position,
  }))
  return [...builtin, ...own]
}

/** What decides whether a reader may see a marker: the kind's sensitivity, and which kinds exist at all. */
export interface MarkerRules {
  sensitive: Set<string>
  /** Never shown to readers: no choice on a card opens them. */
  editorsOnly: Set<string>
  whileLiving: Set<string>
  known: (kind: string) => boolean
}

export function markerRules(rows: Pick<MarkerKindRow, 'id' | 'builtin' | 'sensitive' | 'category'>[]): MarkerRules {
  const own = rows.filter((r) => !r.builtin)
  const ownIds = new Set(own.map((r) => r.id))
  return {
    sensitive: new Set([...MARKERS.filter((m) => m.sensitive).map((m) => m.id), ...own.filter(sensitiveOwnKind).map((r) => r.id)]),
    editorsOnly: new Set([...MARKERS.filter((m) => m.editorsOnly).map((m) => m.id), ...own.filter((r) => editorsOnlyCategory(r.category)).map((r) => r.id)]),
    whileLiving: new Set(MARKERS.filter((m) => m.sensitiveWhileLiving).map((m) => m.id)),
    known: (kind) => BY_ID.has(kind) || ownIds.has(kind),
  }
}

/**
 * Whether someone who sees only what is public (a reader, a view link, a reader token) may see this marker on a card
 * they are allowed to see. Sensitive kinds stay with editors; kinds sensitive while the person lives stay with editors
 * until the card says they died. An editor may show one marker to readers on purpose, or keep any one back; the kinds
 * for editors only (sexuality and gender identity, Jehovah's Witnesses) cannot be shown, not even one a card opened
 * before. A kind nobody knows is kept back.
 */
export function shownToReaders(m: Pick<Marker, 'kind' | 'visibility'>, person: { living: boolean }, rules: MarkerRules): boolean {
  if (m.visibility === 'editors') return false
  if (!rules.known(m.kind) || rules.editorsOnly.has(m.kind)) return false
  if (m.visibility === 'readers') return true
  if (rules.sensitive.has(m.kind)) return false
  return !(person.living && rules.whileLiving.has(m.kind))
}

/** Whether a marker would be hidden from readers if nobody chose otherwise: what the card says beside it. */
export const hiddenByDefault = (kind: MarkerKind | undefined, living: boolean) => !kind || kind.sensitive || (living && kind.sensitiveWhileLiving)

/** "1930–1945", "1930–", "–1945" or nothing. */
/**
 * Two cards' markers as one, for a merge of cards or a file read onto a card. The same kind over the same years is one
 * marker: what only the other one says (note, source, certainty) fills the gaps, and the stricter visibility wins, so a
 * marker kept for editors never becomes a reader's. Two different notes are two markers: neither account is lost.
 */
export function uniteMarkers(keep: Marker[], add: Marker[]): Marker[] {
  const key = (m: Marker) => JSON.stringify([m.kind, m.from?.trim() ?? '', m.to?.trim() ?? ''])
  const out = keep.map((m) => ({ ...m }))
  for (const m of add) {
    const same = out.find((k) => key(k) === key(m) && (!k.note || !m.note || k.note.trim() === m.note.trim()))
    if (!same) { out.push(m); continue }
    for (const f of ['note', 'source', 'certainty'] as const) if (!same[f] && m[f]) (same as Record<string, unknown>)[f] = m[f]
    // Strictest first: editors only, then the kind's own rule (no choice made), then readers.
    if (m.visibility === 'editors' || same.visibility === 'editors') same.visibility = 'editors'
    else if (!m.visibility || !same.visibility) delete same.visibility
  }
  return out
}

/** A marker's or a tie's years as the reader's format writes them: `1887–1945`, `1887–` while it goes on, `08.08.1970 – 09.05.1975` with days. */
export const markerYears = (m: Pick<Marker, 'from' | 'to'>, style: DateStyle = pageDateStyle()) => {
  const show = (v: string | undefined) => formatDate((v ?? '').trim(), style.lang, { format: style.format })
  const from = show(m.from), to = show(m.to)
  const years = /^[~<>]?\d{3,4}$/
  if (from && to) return from === to ? from : years.test(from) && years.test(to) ? `${from}–${to}` : `${from}${DASH}${to}`
  if (from) return years.test(from) ? `${from}–` : `${from}${DASH.trimEnd()}`
  if (to) return `–${to}`
  return ''
}

/** The categories whose markers are drawn, decided by whoever reads the chart (lib/chart-layers.ts). */
export interface MarkerFilter { markers: boolean; hidden: string[] }

/**
 * The kinds to draw beside each card: one per kind, in catalogue order, only kinds this page knows (a reader is never
 * sent a sensitive kind of the archive's own) and only categories the viewer has not turned off.
 */
export function chartMarks(persons: { id: string; hidden?: boolean; markers?: Marker[] }[], byId: Map<string, MarkerKind>, filter: MarkerFilter) {
  const out = new Map<string, MarkerKind[]>()
  if (!filter.markers) return out
  for (const p of persons) {
    if (p.hidden || !p.markers?.length) continue
    const kinds = [...new Set(p.markers.map((m) => m.kind))].map((k) => byId.get(k)).filter((k): k is MarkerKind => !!k && !filter.hidden.includes(k.category)).sort((a, b) => a.position - b.position)
    if (kinds.length) out.set(p.id, kinds)
  }
  return out
}

/** What the legend lists: the categories that the drawn markers belong to, each with its kinds and how many cards carry them. */
export function legendOf(marks: Map<string, MarkerKind[]>) {
  const count = new Map<string, { kind: MarkerKind; cards: number }>()
  for (const kinds of marks.values()) for (const k of kinds) count.set(k.id, { kind: k, cards: (count.get(k.id)?.cards ?? 0) + 1 })
  const groups = new Map<string, { kind: MarkerKind; cards: number }[]>()
  for (const row of [...count.values()].sort((a, b) => a.kind.position - b.kind.position)) groups.set(row.kind.category, [...(groups.get(row.kind.category) ?? []), row])
  const order = (c: string) => { const i = MARKER_CATEGORIES.findIndex((x) => x.id === c); return i < 0 ? MARKER_CATEGORIES.length : i }
  return [...groups].sort(([a], [b]) => order(a) - order(b)).map(([category, kinds]) => ({ category, color: kinds[0].kind.color, kinds }))
}

/**
 * How many markers the badge at a portrait's shoulder shows; with more, it also says how many there are. Screen
 * (components/graph-parts.tsx CardMarks) and print (lib/chart-style.ts markPill) share it.
 */
export const MARKS_ON_CARD = 3
