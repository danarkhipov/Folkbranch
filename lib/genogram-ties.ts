// Relationship lines between two people (a "tie"): close, cut off, in conflict, one looked after the other. Person
// markers (lib/genogram.ts) say what someone was; a tie says what two people were to each other. The catalogue
// (lib/genogram-ties-catalogue.ts) is the app's own; the archive may hide catalogue kinds from the picker, and later
// add kinds of its own.
//
// Catalogue labels and descriptions are English phrases, the keys of the interface's tables. Pure: no database, no
// React. Shared by the server (privacy, GEDCOM, history, merges) and the browser (the card, the picker, the chart).
import { MARKER_PALETTE, OWN_CATEGORY, OWN_COLOR, OWN_PREFIX, isColor, markerYears, type MarkerColor } from './genogram'
import { TIE_CATEGORIES, TIES, type TieDef, type TieDirectionRule, type TieLine } from './genogram-ties-catalogue'
import type { Tie, TieDirection } from './types'

export { TIE_CATEGORIES, TIES, type TieCategory, type TieDef, type TieDirectionRule, type TieLine, type TieMid } from './genogram-ties-catalogue'

/** Hiding a catalogue kind from the picker is a `marker_kinds` row whose id is this prefix and the kind's id. */
export const TIE_HIDE_PREFIX = 'tie:'

/** One kind as the picker, the card and the chart show it: the catalogue's, or (later) the archive's own. */
export interface TieKind {
  id: string
  /** From the catalogue: its label and description are phrases to translate. */
  builtin: boolean
  label: string
  description: string
  /** A catalogue category id, `custom`, or the name of a category of the archive's own. */
  category: string
  color: MarkerColor
  direction: TieDirectionRule
  glyph: string
  line: TieLine
  sensitive: boolean
  sensitiveWhileLiving: boolean
  /** Left out of the picker; ties that have it keep it. */
  hidden: boolean
  position: number
}

/** The part of a row of `marker_kinds` that decides which tie kinds exist and which are offered. */
export interface TieKindRow {
  /** `tie:<catalogue id>` hides that kind (builtin, hidden); the archive's own kinds, when they come, are `custom:` ids. */
  id: string
  builtin: boolean
  hidden: boolean
  sensitive: boolean
  label?: string
  description?: string
  category?: string
  color?: string
  position?: number
}

const BY_ID = new Map(TIES.map((t) => [t.id, t]))
const CATEGORY = new Map(TIE_CATEGORIES.map((c) => [c.id, c]))
export const tieDef = (id: string): TieDef | undefined => BY_ID.get(id)
export const tieCategory = (id: string) => CATEGORY.get(id)
export const tieColorOf = (color: MarkerColor) => MARKER_PALETTE[color].light

/** What a tie of an archive's own kind looks like until it can be styled: one plain line, either way round. */
const OWN_LINE: TieLine = { rails: 1, dash: 'solid', zigzag: false, head: 'arrow' }

const isOwn = (r: TieKindRow) => !r.builtin && r.id.startsWith(OWN_PREFIX)

/** The catalogue with the archive's changes: catalogue kinds first, in catalogue order, then the archive's own in its order. */
export function tieKinds(rows: TieKindRow[]): TieKind[] {
  const hiddenBuiltin = new Set(rows.filter((r) => r.builtin && r.hidden && r.id.startsWith(TIE_HIDE_PREFIX)).map((r) => r.id.slice(TIE_HIDE_PREFIX.length)))
  const builtin = TIES.map((t, i): TieKind => ({
    id: t.id, builtin: true, label: t.label, description: t.description, category: t.category, color: CATEGORY.get(t.category)?.color ?? OWN_COLOR,
    direction: t.direction, glyph: t.glyph, line: t.line, sensitive: !!t.sensitive, sensitiveWhileLiving: !!t.sensitiveWhileLiving,
    hidden: hiddenBuiltin.has(t.id), position: i,
  }))
  const own = rows.filter(isOwn).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((r, i): TieKind => ({
    id: r.id, builtin: false, label: r.label ?? '', description: r.description ?? '', category: r.category || OWN_CATEGORY,
    color: r.color && isColor(r.color) ? r.color : CATEGORY.get(r.category ?? '')?.color ?? OWN_COLOR,
    direction: 'optional', glyph: '•', line: OWN_LINE, sensitive: r.sensitive, sensitiveWhileLiving: false, hidden: r.hidden, position: TIES.length + i,
  }))
  return [...builtin, ...own]
}

/** What decides whether a reader may see a tie: the kind's sensitivity, and which kinds exist at all. */
export interface TieRules {
  sensitive: Set<string>
  whileLiving: Set<string>
  known: (kind: string) => boolean
}

export function tieRules(rows: TieKindRow[]): TieRules {
  const own = rows.filter(isOwn)
  const ownIds = new Set(own.map((r) => r.id))
  return {
    sensitive: new Set([...TIES.filter((t) => t.sensitive).map((t) => t.id), ...own.filter((r) => r.sensitive).map((r) => r.id)]),
    whileLiving: new Set(TIES.filter((t) => t.sensitiveWhileLiving).map((t) => t.id)),
    known: (kind) => BY_ID.has(kind) || ownIds.has(kind),
  }
}

type Living = { living: boolean }

/**
 * Whether someone who sees only what is public (a reader, a view link, a reader token) may see this tie. Not when either
 * person is one they cannot see (`unseen`) or is missing from `persons`, nor when an editor kept it back, nor when its kind
 * is unknown. An editor may show one tie to readers on purpose. Otherwise a sensitive kind stays with editors, and a kind
 * sensitive while people live stays with editors until both are dead.
 */
export function tieShownToReaders(
  t: Pick<Tie, 'aId' | 'bId' | 'kind' | 'visibility'>,
  unseen: ReadonlySet<string>,
  persons: ReadonlyMap<string, Living> | readonly (Living & { id: string })[],
  rules: TieRules,
): boolean {
  if (unseen.has(t.aId) || unseen.has(t.bId)) return false
  const find = (id: string): Living | undefined => ('get' in persons ? persons.get(id) : persons.find((p) => p.id === id))
  const a = find(t.aId), b = find(t.bId)
  if (!a || !b) return false
  if (t.visibility === 'editors') return false
  if (!rules.known(t.kind)) return false
  if (t.visibility === 'readers') return true
  if (rules.sensitive.has(t.kind)) return false
  return !(rules.whileLiving.has(t.kind) && (a.living || b.living))
}

/** Whether a tie would be hidden from readers if nobody chose otherwise: what the card says beside it. */
export const tieHiddenByDefault = (kind: TieKind | undefined, anyLiving: boolean) => !kind || kind.sensitive || (anyLiving && kind.sensitiveWhileLiving)

/** The direction a writer may ask for: B towards A is turned round on write. */
export type TieDirectionInput = TieDirection | 'backward'

/**
 * A tie as it is stored. B towards A becomes A towards B with the two ends swapped; a kind that is always mutual
 * (`none`) is made mutual; a kind that always runs one way (`required`) is made forward. An unset direction is mutual,
 * except for a `required` kind, which is forward. The kind's rule is the catalogue's unless the caller knows better
 * (an archive's own kind).
 */
export function normaliseTie<T extends { aId: string; bId: string; kind: string; direction?: TieDirectionInput }>(
  t: T,
  rule: TieDirectionRule | undefined = tieDef(t.kind)?.direction,
): Omit<T, 'direction'> & { direction: TieDirection } {
  const { direction: asked, ...rest } = t
  if (rule === 'none') return { ...rest, direction: 'mutual' }
  const direction: TieDirectionInput = rule === 'required' ? (asked === 'backward' ? 'backward' : 'forward') : asked ?? 'mutual'
  if (direction === 'backward') return { ...rest, aId: t.bId, bId: t.aId, direction: 'forward' }
  return { ...rest, direction }
}

/**
 * Two lists of ties as one, for a merge of cards or a file read onto an archive. The same kind between the same two people
 * (either way round when mutual), the same way, over the same years, is one tie: what only the other one says (note,
 * source, certainty) fills the gaps, and the stricter visibility wins, so a tie kept for editors never becomes a reader's.
 * Two different notes are two ties: neither account is lost. Ties are expected normalised (normaliseTie).
 */
export function uniteTies(keep: Tie[], add: Tie[]): Tie[] {
  const key = (t: Tie) => JSON.stringify([t.kind, t.direction === 'mutual' ? [t.aId, t.bId].sort() : [t.aId, t.bId], t.direction, t.from?.trim() ?? '', t.to?.trim() ?? ''])
  const out = keep.map((t) => ({ ...t }))
  for (const t of add) {
    const same = out.find((k) => key(k) === key(t) && (!k.note || !t.note || k.note.trim() === t.note.trim()))
    if (!same) { out.push({ ...t }); continue }
    for (const f of ['note', 'source', 'certainty'] as const) if (!same[f] && t[f]) (same as Record<string, unknown>)[f] = t[f]
    // Strictest first: editors only, then the kind's own rule (no choice made), then readers.
    if (t.visibility === 'editors' || same.visibility === 'editors') same.visibility = 'editors'
    else if (!t.visibility || !same.visibility) delete same.visibility
  }
  return out
}

/** "1930–1945", "1930–", "–1945" or nothing. */
export const tieYears = markerYears

/** The arrow to write beside the other person's name on `fromPersonId`'s card: → when the tie runs from them, ← when it runs to them, ↔ when mutual. */
export function tieDirectionWords(t: Pick<Tie, 'aId' | 'bId' | 'direction'>, fromPersonId: string): '→' | '←' | '↔\uFE0E' {
  if (t.direction === 'mutual') return '↔\uFE0E'
  return t.bId === fromPersonId && t.aId !== fromPersonId ? '←' : '→'
}

/** The person at the other end of a tie, seen from `personId`; null when `personId` is neither end. */
export const tieOther = (t: Pick<Tie, 'aId' | 'bId'>, personId: string): string | null => (t.aId === personId ? t.bId : t.bId === personId ? t.aId : null)
