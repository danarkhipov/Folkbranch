// Whose name has a line of the chart behind it, and the piece of the line that is there. Only those plates are frosted
// (styles/card-words-tools.css, .crossed): the pieces are drawn on them soft (components/chart-views/soft-lines.tsx).
import type { Person } from '../types'
import type { TieLine } from '../genogram-ties-catalogue'
import type { CardPos, Layout } from './layout-types'
import { AVATAR_CY, AVATAR_R, BADGE_SPACE, CAPTION_W, cardHeight } from './metrics'
import { crosses, type TiePos } from './ties'
import type { Box } from './visible'

type Point = { x: number; y: number }
const CURVE_STEPS = 24
/** Past this from a line its blur is gone, so no piece ends where the eye could see it. */
export const SOFT_REACH = 14

/** What runs behind one name, from the top middle of its plate. `look`: the classes its colour comes from; `ink`: how wide a solid
 *  line would leave as much colour. */
export interface SoftLine { look: string; ink: number; d: string }
type Tie = Pick<TiePos, 'd'> & { kind?: { color: string; line: TieLine } }

const tieInk = ({ rails, dash, zigzag, width = 1.6 }: TieLine) => .7 * rails * width * (zigzag ? 2 : 1) * (dash === 'solid' ? 1 : .6)

/** The part of a stretch inside a box, or nothing. */
function inside(a: Point, b: Point, box: Box): readonly [Point, Point] | null {
  let lo = 0, hi = 1
  for (const [axis, i] of [['x', 0], ['y', 1]] as const) {
    const start = box[i] - a[axis], end = box[i + 2] - a[axis], delta = b[axis] - a[axis]
    if (!delta) { if (start > 0 || end < 0) return null; continue }
    lo = Math.max(lo, (delta > 0 ? start : end) / delta)
    hi = Math.min(hi, (delta > 0 ? end : start) / delta)
  }
  const at = (u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u })
  return lo > hi ? null : [at(lo), at(hi)]
}

/** A path of M, L, H, V, Q, C and Z as short straight stretches. */
function* stretches(d: string): Generator<readonly [Point, Point]> {
  let at: Point = { x: 0, y: 0 }
  for (const [, op, args] of d.matchAll(/([MLHVQC])([^MLHVQCZ]*)/g)) {
    const n = args.trim().split(/[\s,]+/).filter(Boolean).map(Number)
    if (op === 'M') { at = { x: n[0], y: n[1] }; continue }
    if (op === 'Q' || op === 'C') {
      const from = at, end = { x: n.at(-2)!, y: n.at(-1)! }, b = { x: n[0], y: n[1] }, c = { x: n[2], y: n[3] }
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const u = i / CURVE_STEPS, w = 1 - u
        const mix = (k: 'x' | 'y') => op === 'Q' ? w * w * from[k] + 2 * w * u * b[k] + u * u * end[k] : w ** 3 * from[k] + 3 * w * w * u * b[k] + 3 * w * u * u * c[k] + u ** 3 * end[k]
        const next = { x: mix('x'), y: mix('y') }
        yield [at, next]
        at = next
      }
      continue
    }
    const next = op === 'H' ? { x: n[0], y: at.y } : op === 'V' ? { x: at.x, y: n[0] } : { x: n[0], y: n[1] }
    yield [at, next]
    at = next
  }
}

/** The people whose plate, at the largest its words get, a line of the family or a relationship runs behind, with what is seen of it. */
export function crossedPlates(layout: Pick<Layout, 'cards' | 'edges' | 'unions'>, ties: readonly Tie[], people: ReadonlyMap<string, Person>): Map<string, SoftLine[]> {
  const half = CAPTION_W / 2, plateTop = AVATAR_CY + AVATAR_R + 10
  const found = new Set<string>(), pieces = new Map<string, Map<string, SoftLine>>()
  const plate = (c: CardPos): Box => [c.x - half, c.y + plateTop, c.x + half, c.y + cardHeight(people.get(c.id)) - BADGE_SPACE]
  const rows = [...Map.groupBy(layout.cards.values(), (c) => c.y).values()].map((cards) => {
    const plates = cards.map((c) => ({ id: c.id, x: c.x, box: plate(c) })).sort((a, b) => a.x - b.x)
    return { plates, top: plates[0].box[1], bottom: Math.max(...plates.map((p) => p.box[3])) }
  })
  // The same path may serve several children. A tail only takes the press, so it has no look.
  const paths = new Map<string, { look: string; ink: number } | null>()
  for (const e of layout.edges) paths.set(e.tail, null)
  for (const t of ties) paths.set(t.d, t.kind ? { look: `tie c-${t.kind.color}`, ink: tieInk(t.kind.line) } : null)
  for (const e of layout.edges) paths.set(e.path, { look: 'soft-line', ink: 1.5 })
  for (const u of layout.unions) paths.set(u.path, { look: 'soft-union', ink: 2.5 })
  for (const [d, line] of paths) {
    const last = new Map<string, Point>()
    for (const [a, b] of stretches(d)) {
      const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y)
      for (const row of rows) {
        if (row.top > bottom + SOFT_REACH || row.bottom < top - SOFT_REACH) continue
        let lo = 0, hi = row.plates.length
        while (lo < hi) { const mid = (lo + hi) >> 1; if (row.plates[mid].box[2] < left - SOFT_REACH) lo = mid + 1; else hi = mid }
        for (; lo < row.plates.length && row.plates[lo].box[0] <= right + SOFT_REACH; lo++) {
          const { id, x, box } = row.plates[lo]
          if (crosses(a, b, box)) found.add(id)
          const piece = line && inside(a, b, [box[0] - SOFT_REACH, box[1] - SOFT_REACH, box[2] + SOFT_REACH, box[3] + SOFT_REACH])
          if (!piece) continue
          const at = (p: Point) => `${+(p.x - x).toFixed(1)} ${+(p.y - box[1]).toFixed(1)}`
          const own = pieces.get(id) ?? new Map<string, SoftLine>(), key = line.look + line.ink, soft = own.get(key) ?? { ...line, d: '' }, before = last.get(id)
          // Stretches that follow one another stay one line, so their joints do not show.
          soft.d += `${before && before.x === piece[0].x && before.y === piece[0].y ? '' : 'M' + at(piece[0])}L${at(piece[1])}`
          own.set(key, soft); pieces.set(id, own); last.set(id, piece[1])
        }
      }
    }
  }
  return new Map([...found].map((id) => [id, [...pieces.get(id)?.values() ?? []]]))
}
