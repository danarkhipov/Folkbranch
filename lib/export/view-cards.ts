// Which people a close-up of the preview needs: the cards whose place on the drawing meets the window it is drawn through.
// Everyone else is left out of the job, so a thousand portraits are not cut and decoded to look at ten of them.
import { MARGIN, HEADER, AIR, type DrawingView } from '../chart-image'
import { SHEET_GAP } from '../chart-paper'
import { CARD_H } from '../graph/metrics'
import type { Layout } from '../graph/layout'
import type { PrintPlan } from '../graph/print-plan'

/** How far a card's name, portrait and markers reach from its centre and below its top, in chart units: more than they do. */
const REACH_X = 80, REACH_UP = 40, REACH_DOWN = CARD_H + 30

const meets = (v: DrawingView, x: number, y: number, rx: number, up: number, down: number) => x + rx >= v.x && x - rx <= v.x + v.w && y + down >= v.y && y - up <= v.y + v.h

/** The cards of the exported picture that meet `view`. */
export function pictureCardsIn(layout: Layout, chartAt: { x: number; y: number } | undefined, view: DrawingView): Set<string> {
  const { x: bx, y: by, w: bw } = layout.bounds
  const at = chartAt ?? { x: (Math.max(bw, 420) - bw) / 2, y: 0 }
  const ox = MARGIN + at.x - bx, oy = MARGIN + HEADER + AIR + at.y - by
  const found = new Set<string>()
  for (const c of layout.cards.values()) if (meets(view, ox + c.x, oy + c.y, REACH_X, REACH_UP, REACH_DOWN)) found.add(c.id)
  return found
}

/** The cards of the printed sheets (side by side, in points) that meet `view`. */
export function sheetCardsIn(layout: Layout, plan: PrintPlan, view: DrawingView): Set<string> {
  const found = new Set<string>(), s = plan.scale
  for (const c of layout.cards.values()) {
    const sheet = plan.sheets.find((one) => c.x >= one.x0 && c.x < one.x1 && c.y >= one.y0 - 1 && c.y < one.y1)
    if (!sheet) continue
    const x = sheet.col * (plan.widthPt + SHEET_GAP) + plan.area.x + (c.x - sheet.x0) * s
    const y = sheet.row * (plan.heightPt + SHEET_GAP) + plan.area.y + (c.y - sheet.y0) * s
    if (meets(view, x, y, REACH_X * s, REACH_UP * s, REACH_DOWN * s)) found.add(c.id)
  }
  return found
}
