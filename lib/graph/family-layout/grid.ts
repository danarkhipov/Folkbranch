// The rows as they stand on the page, top first, and the height of each gap between them: as tall as its bars need
// (tracks.ts).
import type { Person } from '../../types'
import { CARD_H, cardHeight } from '../metrics'
import { assignTracks, type Net } from '../tracks'
import type { Columns } from './columns'
import { GAP_EDGE, LANE, RANK_SEP } from './spacing'

/** The bars of each gap, in the order they were asked for. */
export function barsByGap() {
  const netsByGap = new Map<number, Net[]>()
  const addNet = (gap: number, above: number[], below: number[]) => {
    const net: Net = { above, below, track: 0 }
    netsByGap.set(gap, [...(netsByGap.get(gap) ?? []), net])
    return net
  }
  return { netsByGap, addNet }
}
export type AddNet = ReturnType<typeof barsByGap>['addNet']

export function pageRows({ rows, blockFor, gap }: Columns, byId: Map<string, Person>, rootsBelow: boolean, print: boolean) {
  const lastRank = rows.length - 1
  const visual = (rank: number) => (rootsBelow ? lastRank - rank : rank)
  const rankOfPerson = (id: string) => blockFor.get(id)?.rank
  /** The gap on the parents' side of a row, as the page's rows it lies between: gap v is under page row v. */
  const gapBefore = (rank: number) => (rootsBelow ? visual(rank) : visual(rank) - 1)

  const heightOf = (id: string) => Math.max(CARD_H, cardHeight(byId.get(id), print))
  const rowHeight: number[] = []
  for (const row of rows) rowHeight[visual(row[0]?.rank ?? 0)] = Math.max(CARD_H, ...row.flatMap((b) => b.slots.filter((s) => byId.has(s)).map(heightOf)))

  /** A clear vertical corridor in a row, near x, for a bar that must leave from between other people. */
  const corridor = (rank: number, x: number, lo: number, hi: number) => {
    const row = rows[rank] ?? []
    const blocked = (c: number) => row.some((b) => c > b.x - b.width / 2 - 8 && c < b.x + b.width / 2 + 8)
    if (!blocked(x)) return x
    const options = row.flatMap((b) => [b.x - b.width / 2 - gap / 2, b.x + b.width / 2 + gap / 2]).filter((c) => !blocked(c) && c > lo && c < hi)
    return options.length ? options.reduce((a, c) => (Math.abs(c - x) < Math.abs(a - x) ? c : a)) : x
  }
  return { lastRank, visual, rankOfPerson, gapBefore, heightOf, rowHeight, corridor }
}
export type PageRows = ReturnType<typeof pageRows>

/** Now the heights: each gap is as tall as its bars need. */
export function heights({ lastRank, rowHeight }: PageRows, netsByGap: Map<number, Net[]>, compactOnScreen: boolean) {
  const tracksOf = new Map<number, number>()
  for (const [gap, nets] of netsByGap) tracksOf.set(gap, assignTracks(nets))
  // At overview zoom faces extend above the card. Leave the extra room above them.
  const clearance = compactOnScreen ? 36 : 0
  const gapHeight = (gap: number) => clearance + Math.max(RANK_SEP, 2 * GAP_EDGE + ((tracksOf.get(gap) ?? 1) - 1) * LANE)
  const rowTop: number[] = []
  let y = 0
  for (let v = 0; v <= lastRank; v++) {
    rowTop[v] = y
    y += rowHeight[v] + gapHeight(v)
  }
  const gapTop = (gap: number) => (gap < 0 ? -gapHeight(gap) : rowTop[gap] + rowHeight[gap])
  const netY = (gap: number, net: Net) => gapTop(gap) + (gapHeight(gap) - clearance - ((tracksOf.get(gap) ?? 1) - 1) * LANE) / 2 + net.track * LANE
  /** The height between two rows, clear of every caption: where a smooth line may curve. */
  const bandOf = (gap: number) => [gapTop(gap), gapTop(gap) + gapHeight(gap)] as const
  return { rowTop, netY, bandOf }
}
export type Heights = ReturnType<typeof heights>
