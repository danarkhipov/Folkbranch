// The measures of the chart, and the two shapes every stage works with: a block of partners and a family of children.
import type { CardPos } from '../layout-types'
import { CAPTION_W } from '../metrics'
import type { Pt } from '../edge-paths'
import type { OrderNode } from '../order'
import { boxOf, type Box } from '../visible'

export const RANK_SEP = 76
export const NODE_SEP = 22
/** A line passing through a row takes this little room, and stays clear of captions on both sides. */
export const PASS_W = 16
export const LANE = 16
/** A card placed by hand stays put: everyone else in its row gives way. */
export const PIN_WEIGHT = 1e6
/** How often the rows are swept up and down: a large family needs many sweeps before its far rows stop moving. */
export const SETTLE_ROUNDS = 30
/** How far aside one smooth curve may take a line, in the half-heights of its gap: past this it lies almost flat. */
export const SWING = 3.5
/** On paper a wide chart is a small one: a line is made straight only where that costs little width (the screen pays 1 a pixel). */
export const PRINT_WIDTH_PRICE = 40
/** The gain in size on a sheet that is worth the other order of the rows when printing. */
export const PAPER_GAIN = 1.05
/** Between a bar and the rows above and below it. */
export const GAP_EDGE = 26

/** Past the card's text, however it wraps, and past its plus buttons. */
export const cardBox = (c: CardPos): Box => [c.x - CAPTION_W / 2, c.y - 30, c.x + CAPTION_W / 2, c.y + 272]

export interface Block extends OrderNode { rank: number; x: number; width: number }

/** A box around points, out to the next hundredth of a pixel: the paths are written to hundredths. */
export const roomyBox = (points: Pt[]): Box => {
  const [x1, y1, x2, y2] = boxOf(points)
  return [Math.floor(x1 * 100) / 100, Math.floor(y1 * 100) / 100, Math.ceil(x2 * 100) / 100, Math.ceil(y2 * 100) / 100]
}

export const mean = (xs: number[]) => xs.reduce((a, c) => a + c, 0) / xs.length

export interface Family { key: string; parents: string[]; children: string[] }
