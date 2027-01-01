// What the editors of relationship lines need besides the rules in lib/genogram-ties.ts: which way a tie runs as seen
// from one of its people, which ways its kind allows, a card's ties in order, and the small sample of a line that the
// card, the picker and the chart's bar show beside a kind's name. Pure: no React, no requests.
import type { TieDirectionRule, TieLine } from './genogram-ties-catalogue'
import type { Tie } from './types'

/** Which way a tie runs, seen from the person named first: towards the other, from the other, or both ways. */
export type TieWay = 'forward' | 'backward' | 'mutual'

/** The ways a kind may run: none to choose for an always-mutual kind, one of two ends for a one-way kind, else all three. */
export function tieWays(rule: TieDirectionRule | undefined): TieWay[] {
  if (rule === 'none') return []
  if (rule === 'required') return ['forward', 'backward']
  return ['forward', 'backward', 'mutual']
}

/** A way the kind allows: always-mutual kinds are mutual, a one-way kind made mutual runs from the first person. */
export function fitWay(way: TieWay, rule: TieDirectionRule | undefined): TieWay {
  if (rule === 'none') return 'mutual'
  if (rule === 'required' && way === 'mutual') return 'forward'
  return way
}

/** The next way, for a button that turns a tie round: A → B, B → A, then both ways when the kind allows it. */
export function nextWay(way: TieWay, rule: TieDirectionRule | undefined): TieWay {
  const ways = tieWays(rule)
  if (!ways.length) return 'mutual'
  const at = ways.indexOf(way)
  return ways[(at + 1) % ways.length]
}

/** How a stored tie runs as seen from `fromId` (one of its people). */
export function wayFrom(t: Pick<Tie, 'aId' | 'bId' | 'direction'>, fromId: string): TieWay {
  if (t.direction === 'mutual') return 'mutual'
  return t.aId === fromId ? 'forward' : 'backward'
}

/** A way seen from `fromId` turned into the way seen from the tie's stored first person, which is what a change sends. */
export function wayAsStored(way: TieWay, fromId: string, t: Pick<Tie, 'aId'>): TieWay {
  if (way === 'mutual' || t.aId === fromId) return way
  return way === 'forward' ? 'backward' : 'forward'
}

/** A person's ties: by kind in the catalogue's order, then by the year they began. */
export function tiesOf(ties: readonly Tie[] | undefined, personId: string, order: (kind: string) => number = () => 0): Tie[] {
  const year = (t: Tie) => parseInt(t.from?.match(/\d{3,4}/)?.[0] ?? '', 10) || Number.MAX_SAFE_INTEGER
  return (ties ?? []).filter((t) => t.aId === personId || t.bId === personId).sort((a, b) => order(a.kind) - order(b.kind) || year(a) - year(b))
}

/** The ties between two people, either way round. */
export const tiesBetween = (ties: readonly Tie[] | undefined, a: string, b: string) =>
  (ties ?? []).filter((t) => (t.aId === a && t.bId === b) || (t.aId === b && t.bId === a))

/** Lines and filled shapes of a small sample, in a box `w` by `h`. */
export interface Swatch {
  strokes: { d: string; dash?: string; width: number }[]
  fills: string[]
  /** Open arrowheads and the outlines of mid symbols: stroked, not filled. */
  outlines: string[]
}

const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * A straight sample of how a kind is drawn: its rails, dashes, zigzag, the symbol in the middle and the arrowheads, so
 * a kind can be told apart before it is on the chart. `way` decides the arrowheads: forward points right, backward
 * left; a mutual tie has them only when its kind has them at both ends.
 */
export function swatchOf(line: TieLine, way: TieWay, w = 28, h = 10): Swatch {
  const y = h / 2
  const pad = 1.5
  const head = line.head && (way !== 'mutual' || line.head === 'both')
  const x0 = pad + (head && (way === 'backward' || line.head === 'both') ? 3 : 0)
  const x1 = w - pad - (head && way !== 'backward' ? 3 : 0)
  const gap = line.rails === 1 ? [0] : line.rails === 2 ? [-1.4, 1.4] : [-2.4, 0, 2.4]
  const width = r1(((line.width ?? 1.6) / 1.6) * (line.rails === 1 ? 1.4 : 1))
  const dash = line.dash === 'dotted' ? '1 2' : line.dash === 'dashed' ? '3 2' : undefined
  const strokes = gap.map((dy) => {
    if (!line.zigzag) return { d: `M${r1(x0)} ${r1(y + dy)}H${r1(x1)}`, dash, width }
    const amp = 1.6, step = 2
    let d = `M${r1(x0)} ${r1(y + dy)}`
    for (let x = x0 + step, up = true; x < x1; x += step, up = !up) d += `L${r1(x)} ${r1(y + dy + (up ? -amp : amp))}`
    return { d: `${d}L${r1(x1)} ${r1(y + dy)}`, dash, width }
  })
  const fills: string[] = []
  const outlines: string[] = []
  const tip = (atRight: boolean) => {
    const x = atRight ? w - pad : pad, back = atRight ? x - 4 : x + 4
    const d = `M${r1(back)} ${r1(y - 3)}L${r1(x)} ${r1(y)}L${r1(back)} ${r1(y + 3)}`
    if (line.head === 'open') outlines.push(d)
    else fills.push(`${d}Z`)
  }
  if (head) {
    if (line.head === 'both') { tip(true); tip(false) }
    else tip(way !== 'backward')
  }
  const cx = r1(w / 2)
  const circle = (r: number) => `M${r1(cx - r)} ${r1(y)}a${r} ${r} 0 1 0 ${r1(2 * r)} 0a${r} ${r} 0 1 0 ${r1(-2 * r)} 0Z`
  switch (line.mid) {
    case 'dot': fills.push(circle(1.8)); break
    case 'coin': fills.push(circle(2.4)); break
    case 'target': outlines.push(circle(2.6)); fills.push(circle(1)); break
    case 'bar1': outlines.push(`M${cx} ${r1(y - 3.5)}V${r1(y + 3.5)}`); break
    case 'bars2': outlines.push(`M${r1(cx - 1.4)} ${r1(y - 3.5)}V${r1(y + 3.5)}M${r1(cx + 1.4)} ${r1(y - 3.5)}V${r1(y + 3.5)}`); break
    case 'bars-circle': outlines.push(`M${r1(cx - 1.4)} ${r1(y - 3.5)}V${r1(y + 3.5)}M${r1(cx + 1.4)} ${r1(y - 3.5)}V${r1(y + 3.5)}`, circle(3.6)); break
    case 'cross': outlines.push(`M${r1(cx - 2.5)} ${r1(y - 2.5)}L${r1(cx + 2.5)} ${r1(y + 2.5)}M${r1(cx + 2.5)} ${r1(y - 2.5)}L${r1(cx - 2.5)} ${r1(y + 2.5)}`); break
    case 'plus': outlines.push(`M${r1(cx - 3)} ${r1(y)}H${r1(cx + 3)}M${cx} ${r1(y - 3)}V${r1(y + 3)}`); break
    case 'diamond': fills.push(`M${cx} ${r1(y - 3)}L${r1(cx + 3)} ${r1(y)}L${cx} ${r1(y + 3)}L${r1(cx - 3)} ${r1(y)}Z`); break
    case 'star': fills.push(`M${cx} ${r1(y - 3.5)}L${r1(cx + 1)} ${r1(y - 1)}L${r1(cx + 3.5)} ${r1(y)}L${r1(cx + 1)} ${r1(y + 1)}L${cx} ${r1(y + 3.5)}L${r1(cx - 1)} ${r1(y + 1)}L${r1(cx - 3.5)} ${r1(y)}L${r1(cx - 1)} ${r1(y - 1)}Z`); break
  }
  return { strokes, fills, outlines }
}

/**
 * Whether the line itself is held back from readers, for the lock beside it: an editor's choice first, else its kind's rule.
 * An unknown kind is hidden whatever was chosen, as the server hides it. `anyLiving`: either person is alive. That a person
 * is hidden from readers is said by their own lock, not by this one.
 */
export function tieHiddenFromReaders(t: Pick<Tie, 'visibility'>, kind: { sensitive: boolean; sensitiveWhileLiving: boolean } | undefined, anyLiving: boolean) {
  if (!kind || t.visibility === 'editors') return true
  if (t.visibility === 'readers') return false
  return kind.sensitive || (anyLiving && kind.sensitiveWhileLiving)
}

/** Person markers that say half of what a tie says: the tie kind to suggest beside them in the marker picker. */
export const MARKER_TIE_HINT: Record<string, string> = {
  favorite: 'favourite',
  scapegoat: 'scapegoating',
  'parentified-child': 'parentification',
  'cut-off': 'cut-off',
  caregiver: 'care',
  breadwinner: 'financial-support',
}
