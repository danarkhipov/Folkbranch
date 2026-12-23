// The symbols of the chart that the legend explains: people, marriage, divorce, adoption, uncertainty. One list, read by
// the legend panel on the screen, the print dialog's preview, the PDF and the picture, so the four never drift apart.
// Pure: no React, no canvas. A swatch is data; each view draws it with its own pen.
import { COLORS, RINGS } from './chart-style'
import { unionEnd, type Certainty, type Sex, type Union } from './types'
import type { ChartStyle, LineColors } from './graph/edge-paths'
import type { LineStyle } from './graph/layout'

/** The dashes of each kind of parent line, in chart units; the screen's stylesheet and the print use these. */
export const LINE_DASH: Record<LineStyle, number[] | undefined> = { solid: undefined, adopted: [8, 5], foster: [3, 3.5], step: [14, 4, 2, 4], assumed: [1.5, 5] }
/** Partners who did not marry. */
export const CIVIL_DASH = [7, 4]

/** Slashes across the line of a union that ended, as genograms draw them: two for a divorce, one for a separation. */
/** `k` scales the slashes with a thicker line (lib/graph/edge-paths.ts, endMarkScale). */
export const endMarks = (x: number, y: number, n = 2, k = 1) => (n === 1 ? [0] : [-4, 4]).map((d) => `M${+(x + (d - 4) * k).toFixed(2)} ${+(y + 9 * k).toFixed(2)}L${+(x + (d + 4) * k).toFixed(2)} ${+(y - 9 * k).toFixed(2)}`).join('')

/** Marks a phrase the translation tables must have: the words are looked up where they are shown. */
const i18n = (phrase: string) => phrase

export type SymbolId = 'man' | 'woman' | 'marriage' | 'partners' | 'birth' | 'divorce' | 'separation' | 'widowed' | 'adopted' | 'foster' | 'step' | 'uncertain-link' | 'uncertain-person'

/** What a swatch looks like: a portrait ring, or a stretch of line with the marks on it. */
export type Swatch =
  | { ring: 'M' | 'F' | 'U'; assumed?: boolean }
  | { line: LineStyle | 'civil'; union?: boolean; dot?: 'filled' | 'open'; slashes?: 1 | 2 }

export interface SymbolDef { id: SymbolId; /** The English words; translated where shown. */ label: string; /** The same in a word or two, for the key on paper. */ short: string; swatch: Swatch }

export const SYMBOLS: readonly SymbolDef[] = [
  { id: 'man', short: i18n('Man'), label: i18n('Man'), swatch: { ring: 'M' } },
  { id: 'woman', short: i18n('Woman'), label: i18n('Woman'), swatch: { ring: 'F' } },
  { id: 'marriage', short: i18n('Marriage'), label: i18n('Marriage; children come from the dot'), swatch: { line: 'solid', union: true, dot: 'filled' } },
  { id: 'partners', short: i18n('Unmarried partners'), label: i18n('Unmarried partners: dashed line'), swatch: { line: 'civil', union: true, dot: 'open' } },
  { id: 'birth', short: i18n('Birth child'), label: i18n('Birth child'), swatch: { line: 'solid' } },
  { id: 'divorce', short: i18n('Divorce'), label: i18n('Divorce: two slashes on the line'), swatch: { line: 'solid', union: true, slashes: 2 } },
  { id: 'separation', short: i18n('Separation'), label: i18n('Separation: one slash'), swatch: { line: 'solid', union: true, slashes: 1 } },
  { id: 'widowed', short: i18n('Widowed'), label: i18n('Widowed: the line is not crossed out; the death shows on the card'), swatch: { line: 'solid', union: true, dot: 'filled' } },
  { id: 'adopted', short: i18n('Adopted child'), label: i18n('Adopted child'), swatch: { line: 'adopted' } },
  { id: 'foster', short: i18n('Foster child'), label: i18n('Foster child'), swatch: { line: 'foster' } },
  { id: 'step', short: i18n('Stepchild'), label: i18n('Stepchild'), swatch: { line: 'step' } },
  { id: 'uncertain-link', short: i18n('Uncertain link'), label: i18n('Uncertain link'), swatch: { line: 'assumed' } },
  { id: 'uncertain-person', short: i18n('Uncertain person'), label: i18n('Uncertain person'), swatch: { ring: 'U', assumed: true } },
]

/** What the picture holds: the people, and the lines drawn between them. */
export interface ChartFacts {
  persons: readonly { sex: Sex; certainty?: Certainty; hidden?: boolean }[]
  edges: readonly { style: LineStyle }[]
  unions: readonly { union: Pick<Union, 'kind' | 'endDate' | 'endKind'> }[]
}

/** The symbols this chart uses, in the legend's order: nothing is explained that is not on the page. */
export function usedSymbols({ persons, edges, unions }: ChartFacts): SymbolId[] {
  const used = new Set<SymbolId>()
  for (const p of persons) {
    if (p.hidden) continue
    if (p.sex === 'M') used.add('man')
    if (p.sex === 'F') used.add('woman')
    if (p.certainty === 'assumed') used.add('uncertain-person')
  }
  for (const e of edges) used.add(e.style === 'solid' ? 'birth' : e.style === 'assumed' ? 'uncertain-link' : e.style)
  for (const { union } of unions) {
    const end = unionEnd(union)
    if (end === 'divorced') used.add('divorce')
    else if (end === 'separated') used.add('separation')
    else if (end === 'widowed') used.add('widowed')
    else used.add(union.kind === 'civil' ? 'partners' : 'marriage')
  }
  return SYMBOLS.filter((s) => used.has(s.id)).map((s) => s.id)
}

/** Whether the ring of a portrait tells the sex: with a ring of one colour, or none, there is nothing to explain. */
export const ringTellsSex = (style: Partial<ChartStyle>) => !style.avatar || (style.avatar.color === null && style.avatar.ring > 0)
/** Whether a symbol has a place in the key of a chart drawn in this style. */
export const symbolInStyle = (id: SymbolId, style: Partial<ChartStyle>) => (id !== 'man' && id !== 'woman') || ringTellsSex(style)

/** A drawn shape, in a box centred on 0, 0 that is 28 wide: an SVG path with how it is stroked and filled. */
export interface Shape { d: string; stroke?: string; width?: number; dash?: number[]; fill?: string }
/** The width every swatch is drawn in. */
export const SWATCH_W = 28

const circle = (r: number, cx = 0, cy = 0) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const RING_FILL: Record<string, string> = { M: '#d5dfe0', F: '#efdccf', U: COLORS.avatarBack }

/** A swatch as shapes, in the colours the print uses. */
export function swatchShapes(s: Swatch, colors?: LineColors): Shape[] {
  if ('ring' in s) {
    const shapes: Shape[] = [{ d: circle(5.5), stroke: RINGS[s.ring], width: 2.4, fill: RING_FILL[s.ring] }]
    if (s.assumed) shapes.push({ d: circle(9), stroke: '#948b7a', width: 1.4, dash: [2.5, 2.5] })
    return shapes
  }
  const ink = s.union ? 2.2 : 1.5
  const dash = s.line === 'civil' ? CIVIL_DASH : LINE_DASH[s.line]
  const shapes: Shape[] = [{ d: 'M-13 0H13', stroke: (s.union ? colors?.unionOnPaper : colors?.onPaper) ?? COLORS.line, width: ink, dash }]
  if (s.dot) shapes.push({ d: circle(4), stroke: colors?.dot ?? COLORS.ink, width: 1.5, fill: s.dot === 'open' ? COLORS.paper : colors?.dot ?? COLORS.ink })
  if (s.slashes) shapes.push({ d: endMarks(5, 0, s.slashes), stroke: COLORS.ink, width: 1.75 })
  return shapes
}
