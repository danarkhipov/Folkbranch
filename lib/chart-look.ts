// How the family's chart looks: the archive's one choice of lines, portraits and paper, the same for everyone who opens it.
// Kept in the settings under `chartLook`; nothing saved means the look the app always had. Here is what can be chosen, how
// a choice is read back safely, and how it becomes the style every view of the chart draws with (screen, print, picture,
// SVG). The choices are kept in harmony: sizes follow the line's width, and a colour too pale for its paper is darkened.
// Pure, so the server, the page and the tests share it.
import type { AvatarEdge, AvatarShape } from './chart-avatar'
import type { SheetPattern } from './chart-sheet'
import { DEFAULT_CHART_STYLE, type ChartStyle, type LineKind } from './graph/edge-paths'

export const LOOK_VALUES = {
  /** straight: children centred under their parents, lines without steps; stepped: rows packed closer, a line may step aside. */
  route: ['straight', 'stepped'],
  lines: ['square', 'rounded', 'smooth'],
  lineColor: ['classic', 'grey', 'ink', 'teal', 'olive', 'plum'],
  /** The marriage line: `same` follows the lines of kinship. */
  unionColor: ['same', 'grey', 'ink', 'teal', 'olive', 'plum'],
  /** Old archives can retain the smaller dot. The window only toggles visibility. */
  dot: ['none', 'small', 'normal'],
  marriage: ['single', 'double'],
  shape: ['circle', 'rounded', 'square'],
  frame: ['none', 'thin', 'normal'],
  frameColor: ['sex', 'ink', 'stone', 'gold', 'teal'],
  edge: ['none', 'dashed', 'double', 'stamp'],
  /** People without a photo. */
  faces: ['drawn', 'silhouette', 'initials'],
  paper: ['landing', 'milk', 'white', 'watercolor', 'linen', 'kraft', 'parchment', 'cardboard'],
  pattern: ['dots', 'grid', 'none'],
  contrast: ['low', 'medium'],
} as const
type Choices = { -readonly [K in keyof typeof LOOK_VALUES]: (typeof LOOK_VALUES)[K][number] }
export interface ChartLook extends Choices {
  /** How round the corners are, as a multiple of what suits the width. */
  round: number
  /** The light mat around a portrait. */
  mat: boolean
}
/** What the window offers. */
export const LOOK_CHOICES = { ...LOOK_VALUES, lineColor: ['grey', 'ink', 'teal', 'olive', 'plum'] } as const
export const LOOK_RANGE = { round: { min: 0.5, max: 2.5, step: 0.25 } } as const

/** What the app looked like before there was a choice. */
export const DEFAULT_LOOK: ChartLook = {
  route: 'straight', lines: 'rounded', round: 1, lineColor: 'grey', unionColor: 'same', dot: 'normal', marriage: 'single',
  shape: 'circle', frame: 'normal', frameColor: 'sex', mat: true, edge: 'none', faces: 'drawn',
  paper: 'milk', pattern: 'dots', contrast: 'low',
}
export const LOOK_KEYS = Object.keys(DEFAULT_LOOK) as (keyof ChartLook)[]

const onStep = (v: unknown, { min, max, step }: { min: number; max: number; step: number }) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v / step) * step)) : undefined)

/** Choices there were once, and the nearest of today's: a look kept with one of them (an archive's, or "My choice" on a device) goes on with that. */
const RETIRED: Partial<Record<keyof ChartLook, Record<string, string>>> = {
  lineColor: { classic: 'grey', brown: 'grey' }, unionColor: { brown: 'grey' }, shape: { oval: 'circle' }, frame: { thick: 'normal' }, frameColor: { rust: 'gold' }, edge: { ticks: 'dashed' },
  paper: { ochre: 'parchment', blush: 'landing' },
}

/** Whatever was saved, as a whole look: a part that is missing, damaged or from a newer app is the default's. */
export function readLook(saved: unknown): ChartLook {
  let j = saved
  if (typeof j === 'string') { try { j = JSON.parse(j) } catch { j = null } }
  const given = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>
  const out: Record<string, unknown> = { ...DEFAULT_LOOK }
  for (const [key, values] of Object.entries(LOOK_VALUES)) {
    const value = RETIRED[key as keyof ChartLook]?.[String(given[key])] ?? given[key]
    if ((values as readonly unknown[]).includes(value)) out[key] = value
  }
  out.round = onStep(given.round, LOOK_RANGE.round) ?? DEFAULT_LOOK.round
  if (typeof given.mat === 'boolean') out.mat = given.mat
  return out as unknown as ChartLook
}
export const sameLook = (a: ChartLook, b: ChartLook, keys: readonly (keyof ChartLook)[] = LOOK_KEYS) => keys.every((k) => a[k] === b[k])
/** Which parts of two looks differ, in the order they are chosen. */
export const lookDiff = (a: ChartLook, b: ChartLook) => LOOK_KEYS.filter((k) => a[k] !== b[k])

// ── Colours ──────────────────────────────────────────────────────────────────────────────────────────────
export const LINE_COLORS: Record<ChartLook['lineColor'], string> = { classic: '#736b5c', grey: '#736b5c', ink: '#4a3d31', teal: '#4f7479', olive: '#6c7451', plum: '#76607a' }
export const FRAME_COLORS: Record<Exclude<ChartLook['frameColor'], 'sex'>, string> = { ink: '#3a2e25', stone: '#857c6c', gold: '#96722f', teal: '#4f7479' }
export const PAPER_COLORS: Record<ChartLook['paper'], string> = { landing: '#f3ebdd', milk: '#f5efe3', white: '#fcfaf5', watercolor: '#f7f2e8', linen: '#efe8da', kraft: '#f1e6d1', parchment: '#f2e8d0', cardboard: '#ede7db' }
/** Both sexes' rings and the unknown one's, as the stylesheet has them. */
export const SEX_RINGS = { M: '#5c7a82', F: '#b4694f', U: '#8a8272' } as const

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const mixColors = (a: string, b: string, t: number) => `#${channels(a).map((c, i) => Math.round(c + (channels(b)[i] - c) * t).toString(16).padStart(2, '0')).join('')}`
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG contrast of two colours, 1 to 21. */
export const contrastOf = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
/** The least a line or a frame may stand out from its paper (WCAG 1.4.11). */
export const MIN_CONTRAST = 3
/** The colour, darkened just enough to be seen on this paper. */
export function readableOn(color: string, paper: string) {
  let out = color
  for (let t = 0.04; contrastOf(out, paper) < MIN_CONTRAST && t <= 1; t += 0.04) out = mixColors(color, '#2a2620', t)
  return out
}

export function visibleLookControls(look: ChartLook) {
  return { round: look.lines !== 'square', frameColor: look.frame !== 'none', edge: look.frame !== 'none', mat: look.frame === 'none' || look.edge !== 'stamp', contrast: look.pattern !== 'none' }
}

function inks(look: ChartLook) {
  const paper = PAPER_COLORS[look.paper]
  const line = readableOn(LINE_COLORS[look.lineColor], paper)
  const union = look.unionColor !== 'same' ? readableOn(LINE_COLORS[look.unionColor], paper) : line
  const frame = look.frameColor === 'sex' ? null : readableOn(FRAME_COLORS[look.frameColor], paper)
  return { paper, line, union, frame }
}

// ── Harmony ──────────────────────────────────────────────────────────────────────────────────────────────
/** `fix`: a change the person may take with one press. Without one, it is already done and only said. */
export interface LookNote { id: 'curves-on-grid' | 'grey-on-grid' | 'line-darker' | 'union-darker' | 'frame-darker'; fix?: Partial<ChartLook> }

/** What would look better, the weightiest first, and then what was put right by itself. */
export function lookNotes(look: ChartLook): LookNote[] {
  const notes: LookNote[] = []
  const ink = inks(look)
  if (look.pattern === 'grid' && look.lines === 'smooth') notes.push({ id: 'curves-on-grid', fix: { lines: 'square' } })
  if (look.pattern === 'grid' && (look.lineColor === 'classic' || look.lineColor === 'grey')) notes.push({ id: 'grey-on-grid', fix: { lineColor: 'ink' } })
  if (ink.line !== LINE_COLORS[look.lineColor]) notes.push({ id: 'line-darker' })
  if (look.unionColor !== 'same' && ink.union !== LINE_COLORS[look.unionColor]) notes.push({ id: 'union-darker' })
  if (look.frame !== 'none' && look.frameColor !== 'sex' && ink.frame !== FRAME_COLORS[look.frameColor]) notes.push({ id: 'frame-darker' })
  return notes
}

// ── From a look to what is drawn ─────────────────────────────────────────────────────────────────────────
const DOTS = { none: 0, small: 2.2, normal: DEFAULT_CHART_STYLE.dot }
const RING_WIDTH = { none: 0, thin: 1.5, normal: 2.5 }
const AVATAR_KEYS = ['shape', 'frame', 'frameColor', 'mat', 'edge'] as const
const SHEET_KEYS = ['paper', 'pattern', 'contrast'] as const

/** How strongly the pattern stands out: the dots of the app are the low one. Lines cover more, so they are fainter. */
const PATTERN_INK = { dots: { low: 0.2, medium: 0.36 }, grid: { low: 0.08, medium: 0.15 } }

const made = new Map<string, Partial<ChartStyle>>()
/**
 * The style the layout and every renderer take. A part left as it was is left out, so that it goes the way it always went,
 * to the pixel. The same look gives the same object, which the layout's cache relies on.
 */
export function chartStyleOf(look: ChartLook): Partial<ChartStyle> {
  if (sameLook(look, DEFAULT_LOOK)) return DEFAULT_CHART_STYLE
  const key = LOOK_KEYS.map((k) => look[k]).join(' ')
  let style = made.get(key)
  if (!style) {
    const ink = inks(look)
    const classic = look.lineColor === 'grey' && look.unionColor === 'same'
    style = {
      lines: look.lines as LineKind, lineWidth: DEFAULT_CHART_STYLE.lineWidth, dot: DOTS[look.dot], marriage: look.marriage, round: look.round,
      ...(look.route === 'stepped' ? { straight: false } : {}),
      ...(classic && look.paper === 'milk' ? {} : { colors: { line: ink.line, union: ink.union, onPaper: ink.line, unionOnPaper: ink.union, dot: classic ? null : mixColors(ink.union, '#2a2620', 0.25) } }),
      ...(sameLook(look, DEFAULT_LOOK, AVATAR_KEYS) ? {} : { avatar: { shape: look.shape as AvatarShape, ring: RING_WIDTH[look.frame], mat: look.mat, edge: look.frame === 'none' ? 'none' : look.edge as AvatarEdge, color: look.frame === 'none' ? null : ink.frame } }),
      ...(look.faces === 'drawn' ? {} : { faces: look.faces }),
      ...(sameLook(look, DEFAULT_LOOK, SHEET_KEYS) ? {} : { sheet: { paper: ink.paper, ...(look.paper === 'milk' ? {} : { tile: { url: `/textures/${look.paper}.webp`, side: look.paper === 'landing' ? 128 : 192 } }), pattern: look.pattern as SheetPattern, ink: look.pattern === 'none' ? ink.paper : mixColors(ink.paper, '#695c3e', PATTERN_INK[look.pattern][look.contrast]) } }),
    }
    if (made.size > 200) made.clear()
    made.set(key, style)
  }
  return style
}

// ── Ready looks ──────────────────────────────────────────────────────────────────────────────────────────
export type PresetId = 'classic' | 'straight' | 'soft' | 'album' | 'press' | 'clear'
export const LOOK_PRESETS: readonly { id: PresetId; look: ChartLook }[] = [
  { id: 'classic', look: DEFAULT_LOOK },
  { id: 'straight', look: { ...DEFAULT_LOOK, lines: 'square', lineColor: 'ink', dot: 'small', shape: 'rounded', frame: 'thin', paper: 'white', pattern: 'grid' } },
  { id: 'soft', look: { ...DEFAULT_LOOK, lines: 'smooth', round: 1.5, lineColor: 'teal', dot: 'small', frame: 'thin', edge: 'double', paper: 'landing', pattern: 'none' } },
  { id: 'album', look: { ...DEFAULT_LOOK, lineColor: 'olive', dot: 'small', frameColor: 'gold', paper: 'parchment', pattern: 'none' } },
  { id: 'press', look: { ...DEFAULT_LOOK, lines: 'square', lineColor: 'ink', dot: 'small', marriage: 'double', shape: 'square', frame: 'thin', frameColor: 'ink', edge: 'stamp', paper: 'cardboard', pattern: 'none' } },
  { id: 'clear', look: { ...DEFAULT_LOOK, lineColor: 'ink', dot: 'small', frameColor: 'ink', paper: 'watercolor', pattern: 'none' } },
]
