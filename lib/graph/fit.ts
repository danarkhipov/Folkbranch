// Where the chart goes so that all of it is on the screen: one function for every way of asking for "show everyone".
import { AVATAR_CY, AVATAR_R, CARD_H, CARD_W } from './metrics'

export interface Rect { x: number; y: number; w: number; h: number }
/** What covers the canvas, in screen px from each of its edges. */
export interface Insets { left: number; top: number; right: number; bottom: number }

/** The smallest zoom that is ever used: even a very large family fits above it. */
export const MIN_ZOOM = 0.005
/** A small chart is not blown up past this. */
export const MAX_FIT_ZOOM = 1.2
/** Air between the chart and the edge of the free area, in screen px. */
export const FIT_MARGIN = 28

export interface FitResult { x: number; y: number; k: number; /** False when the chart is too large even at the smallest zoom. */ fits: boolean }

/**
 * The zoom and shift (screen = chart · k + x, y) that centre `content` in the canvas minus its insets, with a margin.
 * `flipped` charts have the same bounds; the layout already carries the direction, so nothing differs here.
 */
export function fitView(content: Rect, canvas: { w: number; h: number }, insets: Insets, opts: { margin?: number; minK?: number; maxK?: number; anchor?: { x: number; y: number } } = {}): FitResult {
  const { margin = FIT_MARGIN, minK = MIN_ZOOM, maxK = MAX_FIT_ZOOM } = opts
  const free = {
    x: insets.left, y: insets.top,
    w: Math.max(40, canvas.w - insets.left - insets.right),
    h: Math.max(40, canvas.h - insets.top - insets.bottom),
  }
  const aw = Math.max(20, free.w - 2 * margin), ah = Math.max(20, free.h - 2 * margin)
  const wanted = Math.min(aw / Math.max(1, content.w), ah / Math.max(1, content.h))
  const k = Math.min(maxK, Math.max(minK, wanted))
  // On a cropped branch favour the chosen person, stopping at the edge of the drawing.
  const offset = (start: number, span: number, room: number, anchor?: number) => {
    const middle = (start + span / 2) * k
    if (anchor === undefined || room >= span * k) return middle
    return Math.max(start * k + room / 2, Math.min((start + span) * k - room / 2, anchor * k))
  }
  return {
    k,
    x: free.x + free.w / 2 - offset(content.x, content.w, aw, opts.anchor?.x),
    y: free.y + free.h / 2 - offset(content.y, content.h, ah, opts.anchor?.y),
    fits: wanted >= minK - 1e-9,
  }
}

/** The box of the cards together with the boxes of everything else drawn around them (tie curves, labels). */
export function contentBounds(base: Rect, extra: readonly [number, number, number, number][], pad = 10): Rect {
  let x1 = base.x, y1 = base.y, x2 = base.x + base.w, y2 = base.y + base.h
  for (const b of extra) { x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]) }
  return { x: x1 - pad, y: y1 - pad, w: x2 - x1 + 2 * pad, h: y2 - y1 + 2 * pad }
}

/** The middle of a one-marker badge at the portrait's shoulder, from the card's top middle, in chart units at the opening zoom. */
const BADGE_AT = { x: 46, y: AVATAR_CY - 40 }

/** Only the initial, readable crop can put faces behind the tools. Test nearby positions
 * on a grid spaced one portrait radius apart, then around the best one. Never run during a gesture or an explicit fit. */
export function clearOpening(origin: { x: number; y: number; k: number }, { w, h }: { w: number; h: number }, bars: Rect[], cards: { x: number; y: number; /** Has a genogram badge. */ marked?: boolean }[]) {
  if (!bars.length) return origin
  const k = origin.k, radius = Math.max(1, Math.ceil(AVATAR_R * k)), reach = 6 * radius
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h
  const covered = (x: number, y: number, half: number, top = half, bottom = half) => {
    for (const b of bars) if (x > b.x - half && x < b.x + b.w + half && y > b.y - bottom && y < b.y + b.h + top) return true
    return false
  }
  const faces: { x: number; y: number; blocked: boolean }[] = [], badges: { x: number; y: number }[] = []
  let hidden = 0
  for (const card of cards) {
    const x = origin.x + card.x * k, y = origin.y + (card.y + AVATAR_CY) * k
    if (x < -reach || x > w + reach || y < -reach || y > h + reach) continue
    const blocked = inside(x, y) && covered(x, y, radius / 4)
    if (blocked) hidden++
    faces.push({ x, y, blocked })
    if (card.marked) badges.push({ x: origin.x + (card.x + BADGE_AT.x) * k, y: origin.y + (card.y + BADGE_AT.y) * k })
  }
  if (!hidden) return origin
  const edge = radius / 4
  const reachable = (dx: number, dy: number) => badges.filter(({ x, y }) => x + dx > edge && y + dy > edge && x + dx < w - edge && y + dy < h - edge && !covered(x + dx, y + dy, 0)).length
  let best = origin, bestLost = hidden, bestMarks = reachable(0, 0), bestScore = 0, bestDistance = 0
  // Leave space for the border and the larger captions at the opening scale.
  const room = radius + 3, caption = (CARD_H - AVATAR_CY) * k * 1.3
  const consider = (dx: number, dy: number) => {
    const distance = dx * dx + dy * dy
    if (Math.abs(dx) > w / 4 || Math.abs(dy) > h / 3 || distance > reach * reach) return
    let lost = 0, score = 0
    for (const face of faces) {
      if (lost >= hidden || lost > bestLost) return
      const x = face.x + dx, y = face.y + dy
      if (!inside(x, y)) {
        if (face.blocked) lost++ // Pushing a hidden portrait off screen doesn't reveal it.
        if (inside(face.x, face.y)) score--
      } else if (covered(x, y, radius / 4)) lost++
      else if (covered(x, y, radius)) score -= 2
      else if (covered(x, y, room)) score--
      else if (x > room && x < w - room && y > room && y < h - caption && !covered(x, y, CARD_W * k / 2, room, caption)) score += face.blocked ? 2 : 1
    }
    // First uncover more centres. Then keep more badges within reach, then prefer readable names and the smallest move.
    if (lost >= hidden || lost > bestLost) return
    const marks = reachable(dx, dy)
    if (lost === bestLost && (marks < bestMarks || (marks === bestMarks && (score < bestScore || (score === bestScore && distance >= bestDistance))))) return
    best = { x: origin.x + dx, y: origin.y + dy, k }
    bestLost = lost
    bestMarks = marks
    bestScore = score
    bestDistance = distance
  }
  for (let dx = -reach; dx <= reach; dx += radius) for (let dy = -reach; dy <= reach; dy += radius) consider(dx, dy)
  // A badge kept at one edge may leave a face just under the bar at the other: settle that in finer steps.
  if (badges.length && best !== origin) {
    const atX = best.x - origin.x, atY = best.y - origin.y, step = radius / 4
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) consider(atX + i * step, atY + j * step)
  }
  return best
}
