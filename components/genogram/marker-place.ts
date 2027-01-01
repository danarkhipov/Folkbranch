/*
 * Where a card's marker list stands (components/marker-list.tsx): beside its person, right or left, never over them, and
 * off the other people's badges where there is room. Under or over the person only when neither side has the room.
 * Pure: boxes in, a place out.
 */
export interface Box { left: number; top: number; right: number; bottom: number }
export type ListSide = 'right' | 'left' | 'below' | 'above'
export interface ListPlace {
  side: ListSide; left: number; top: number; width: number; maxHeight: number
  /** Where along the list's edge its tail points at the person. */
  tail: number
}

export const GAP = 10
const WIDTH = 332
/** Narrower than this the words break badly: then the list goes under the person instead. */
const MIN_WIDTH = 232
/** A list that moves down off a neighbour's badge still stands beside this much of its person. */
const BESIDE = 32
const CLEAR = 6
/** A long list may end above a badge under it and scroll, if this much of it still shows. */
const SHORTEST = 200

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))
const meets = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

export function placeList({ person, badge, area, badges, faces, maxHeight, measure }: {
  person: Box; badge: Box
  /** The window less the bars, the rail and the open panels. */
  area: Box
  /** Other people's badges and portraits. */
  badges: Box[]; faces: Box[]
  maxHeight: number
  /** The list's own height at a width. */
  measure: (width: number) => number
}): ListPlace {
  const midX = (badge.left + badge.right) / 2, midY = (badge.top + badge.bottom) / 2
  let best: ListPlace | null = null, least = Infinity
  const consider = (side: ListSide, left: number, top: number, width: number, height: number, cost: number) => {
    const box = { left: left - 2, top: top - 2, right: left + width + 2, bottom: top + height + 2 }
    const total = cost + 10 * badges.filter((b) => meets(box, b)).length + 2 * faces.filter((b) => meets(box, b)).length
    if (total >= least) return
    least = total
    const across = side === 'right' || side === 'left'
    const tail = across ? clamp(midY - top, 18, Math.max(18, height - 18)) : clamp(midX - left, 18, Math.max(18, width - 18))
    best = { side, left, top, width, maxHeight: height, tail }
  }

  const tall = Math.min(maxHeight, area.bottom - area.top)
  for (const side of ['right', 'left'] as const) {
    const from = side === 'right' ? Math.max(person.right + GAP, area.left) : area.left
    const to = side === 'right' ? area.right : Math.min(person.left - GAP, area.right)
    const width = Math.min(WIDTH, to - from)
    if (width < MIN_WIDTH) continue
    const height = Math.min(measure(width), tall)
    const left = side === 'right' ? from : to - width
    const fit = (y: number) => clamp(y, area.top, area.bottom - height)
    const start = fit(badge.top)
    const column = badges.filter((b) => b.left < left + width + 2 && b.right > left - 2)
    const tops = [start, ...[person.top, person.bottom - height, ...column.flatMap((b) => [b.bottom + CLEAR, b.top - CLEAR - height])].map(fit)
      .filter((y) => Math.min(y + height, person.bottom) - Math.max(y, person.top) >= BESIDE)]
    for (const top of tops) {
      const cost = (side === 'left' ? .5 : 0) + 3 * Math.abs(top - start) / (person.bottom - person.top || 1)
      consider(side, left, top, width, height, cost)
      const next = Math.min(...column.filter((b) => b.top > top).map((b) => b.top)) - CLEAR - top
      if (next >= SHORTEST && next < height) consider(side, left, top, width, next, cost + 4 * (1 - next / height))
    }
  }

  const width = Math.min(WIDTH, area.right - area.left)
  const natural = Math.min(measure(width), tall)
  for (const side of ['below', 'above'] as const) {
    const room = side === 'below' ? area.bottom - Math.max(person.bottom + GAP, area.top) : Math.min(person.top - GAP, area.bottom) - area.top
    const height = Math.min(natural, room)
    if (height < Math.min(natural, 96)) continue
    const top = side === 'below' ? Math.max(person.bottom + GAP, area.top) : Math.min(person.top - GAP, area.bottom) - height
    for (const x of [midX - width / 2, person.left, person.right - width])
      consider(side, clamp(x, area.left, area.right - width), top, width, height, 25 + (side === 'above' ? 1 : 0) + 10 * (1 - height / natural))
  }
  // No room anywhere (a tiny window): inside the window all the same.
  return best ?? { side: 'below', left: clamp(midX - width / 2, area.left, area.right - width), top: Math.max(area.top, area.bottom - natural), width, maxHeight: natural, tail: width / 2 }
}

/**
 * Whether a pointer at `p` that left the badge at `from` is in the funnel to the list: the triangle from that point to the
 * list's facing edge. A mouse there may cross its own person's portrait without losing the list.
 */
export function inFunnel(p: { x: number; y: number }, from: { x: number; y: number }, list: Box) {
  const pad = 12
  const { left, right, top, bottom } = list
  const [a, b] = from.x <= left ? [{ x: left, y: top - pad }, { x: left, y: bottom + pad }]
    : from.x >= right ? [{ x: right, y: top - pad }, { x: right, y: bottom + pad }]
      : [{ x: left - pad, y: from.y < top ? top : bottom }, { x: right + pad, y: from.y < top ? top : bottom }]
  const turn = (q: typeof p, r: typeof p) => (r.x - q.x) * (p.y - q.y) - (r.y - q.y) * (p.x - q.x)
  const s = [turn(from, a), turn(a, b), turn(b, from)]
  return s.every((n) => n >= 0) || s.every((n) => n <= 0)
}

export const away = (p: { x: number; y: number }, b: Box) => Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right), Math.max(b.top - p.y, 0, p.y - b.bottom))
