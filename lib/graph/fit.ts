// Where the chart goes so that all of it is on the screen: one function for every way of asking for "show everyone".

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
export function fitView(content: Rect, canvas: { w: number; h: number }, insets: Insets, opts: { margin?: number; minK?: number; maxK?: number } = {}): FitResult {
  const { margin = FIT_MARGIN, minK = MIN_ZOOM, maxK = MAX_FIT_ZOOM } = opts
  const free = {
    x: insets.left, y: insets.top,
    w: Math.max(40, canvas.w - insets.left - insets.right),
    h: Math.max(40, canvas.h - insets.top - insets.bottom),
  }
  const aw = Math.max(20, free.w - 2 * margin), ah = Math.max(20, free.h - 2 * margin)
  const wanted = Math.min(aw / Math.max(1, content.w), ah / Math.max(1, content.h))
  const k = Math.min(maxK, Math.max(minK, wanted))
  return {
    k,
    x: free.x + (free.w - content.w * k) / 2 - content.x * k,
    y: free.y + (free.h - content.h * k) / 2 - content.y * k,
    fits: wanted >= minK - 1e-9,
  }
}

/** The box of the cards together with the boxes of everything else drawn around them (tie curves, labels). */
export function contentBounds(base: Rect, extra: readonly [number, number, number, number][], pad = 10): Rect {
  let x1 = base.x, y1 = base.y, x2 = base.x + base.w, y2 = base.y + base.h
  for (const b of extra) { x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]) }
  return { x: x1 - pad, y: y1 - pad, w: x2 - x1 + 2 * pad, h: y2 - y1 + 2 * pad }
}
