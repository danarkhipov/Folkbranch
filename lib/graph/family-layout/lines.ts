// The lines from parents to their children: one family, one shared bar (or one curve each, in the smooth style).
import type { Graph } from '../../types'
import { routePath, sSpan, type Pt, type ResolvedChartStyle, type Route } from '../edge-paths'
import type { CardPos, EdgePos, UnionPos } from '../layout-types'
import { AVATAR_CY, AVATAR_R, UNDER_CAPTION } from '../metrics'
import type { Net } from '../tracks'
import { passKey } from './blocks'
import type { Columns } from './columns'
import type { AddNet, Heights, PageRows } from './grid'
import { mean, roomyBox, SWING, type Family } from './spacing'
import type { Bridge } from './unions'

export type Group = { f: Family; rank: number; kids: string[]; dot?: Bridge; sources: string[]; x: number; legs: { gap: number; net?: Net; to: number }[]; bar: Net; lo: number; hi: number; trunkX: number }

export function groupsOf(byFamily: Map<string, Family>, bridgeOfPair: Map<string, Bridge>, { blockFor, xOf }: Columns, { rankOfPerson, gapBefore }: PageRows, rootsBelow: boolean, addNet: AddNet) {
  const groups: Group[] = []
  for (const f of [...byFamily.values()]) {
    const ps = f.parents.filter((p) => blockFor.has(p))
    if (!ps.length) continue
    const dot = f.parents.length === 2 ? bridgeOfPair.get([...f.parents].sort().join('|')) : undefined
    const x = dot ? dot.x : mean(ps.map(xOf))
    const nearest = Math.max(...ps.map((p) => rankOfPerson(p)!))
    for (const [rank, kids] of Map.groupBy(f.children.filter((c) => blockFor.has(c)), (c) => rankOfPerson(c)!)) {
      const legs: Group['legs'] = []
      let at = x
      for (let r = nearest + 1; r < rank; r++) {
        const to = xOf(passKey(f.key, rank, r))
        const gap = gapBefore(r)
        legs.push({ gap, to, net: to === at ? undefined : addNet(gap, rootsBelow ? [to] : [at], rootsBelow ? [at] : [to]) })
        at = to
      }
      const xs = kids.map(xOf)
      const gap = gapBefore(rank)
      const bar = addNet(gap, rootsBelow ? xs : [at], rootsBelow ? [at] : xs)
      groups.push({ f, rank, kids, dot, sources: ps, x, legs, bar, lo: Math.min(...xs, at), hi: Math.max(...xs, at), trunkX: at })
    }
  }
  return groups
}

export interface LineInput { g: Graph; groups: Group[]; cards: Map<string, CardPos>; unions: UnionPos[]; rootsBelow: boolean; style: ResolvedChartStyle; rows: PageRows; heights: Heights }

export function childLines({ g, groups, cards, unions, rootsBelow, style, rows, heights }: LineInput): EdgePos[] {
  const { gapBefore, heightOf } = rows
  const { netY, bandOf } = heights
  const linksOf = Map.groupBy(g.parentChild, (l) => l.childId)
  const unionById = new Map(unions.map((u) => [u.id, u]))

  /** The card is a portrait over a caption, so a line comes into the portrait from above or under the caption from below. */
  const entryY = (c: CardPos) => (rootsBelow ? c.y + UNDER_CAPTION : c.y + AVATAR_CY - AVATAR_R - 4)
  /** The clickable part of a line stays outside the caption, so a click on a name is a click on the card. */
  const hitEndY = (c: CardPos) => (rootsBelow ? c.y + heightOf(c.id) : entryY(c))

  const edges: EdgePos[] = []
  for (const group of groups) edges.push(...familyLines(group))
  return edges

  function familyLines(g2: Group): EdgePos[] {
    const out: EdgePos[] = []
    const { f, kids, trunkX: x, lo, hi, legs, bar } = g2
    const parentCards = g2.sources.map((p) => cards.get(p)!)
    const start = g2.dot ? unionById.get(g2.dot.u.id)!.y : rootsBelow ? Math.min(...parentCards.map((p) => p.y)) + AVATAR_CY - AVATAR_R - 4 : Math.max(...parentCards.map((p) => p.y)) + UNDER_CAPTION
    const path: Pt[] = [[g2.x, start]]
    /** For a smooth line, the gap each sideways run may curve in, by the index of the point the run starts at. */
    const bands: Route['bands'] = [undefined]
    let at = g2.x
    for (const leg of legs) {
      if (leg.net) {
        const y = netY(leg.gap, leg.net)
        path.push([at, y], [leg.to, y])
        bands.push(bandOf(leg.gap), undefined)
      }
      at = leg.to
    }
    const barGap = gapBefore(g2.rank)
    const barY = netY(barGap, bar)
    const band = bandOf(barGap)
    const down = rootsBelow ? -1 : 1
    const stem = Math.abs(barY - path.at(-1)![1])
    const h = Math.min(sSpan(barY, band), path.length === 1 ? stem : stem / 2, ...kids.map((c) => Math.abs(entryY(cards.get(c)!) - barY)))
    const fork: Pt = [x, barY - down * h]
    // A smooth line has no bar: each child's line curves off the stem, which ends h before the bar's height. That is for one
    // or two children not far off: the curves of many, or a long flat one, run together at the stem and over the portraits
    // beside it, so those share a bar with wide round corners, as wide as the gap between the rows lets them be.
    const smooth = style.lines === 'smooth' && kids.length <= 2 && kids.every((c) => Math.abs(cards.get(c)!.x - x) <= SWING * h)
      && legs.every((leg, i) => !leg.net || Math.abs(leg.to - (i ? legs[i - 1].to : g2.x)) <= SWING * sSpan(netY(leg.gap, leg.net), bandOf(leg.gap)))
    const draw = (route: Route) => routePath(route, style.lines === 'smooth' && !smooth ? { lines: 'rounded', corner: Math.min(3 * style.corner, sSpan(barY, band)) } : style)
    const shared = smooth ? draw({ points: [...path, fork], bands }) : `${draw({ points: [...path, [x, barY]], bands })} M${lo} ${barY}H${hi}`
    const box = roomyBox([...path, [x, barY], [lo, barY], [hi, barY], ...kids.flatMap((c): Pt[] => [[cards.get(c)!.x, entryY(cards.get(c)!)], [cards.get(c)!.x, hitEndY(cards.get(c)!)]])])
    for (const child of kids) {
      const t = cards.get(child)!
      // A child less than a pixel off the stem is on it: the line goes straight, not by a step too small to see.
      const tx = Math.abs(t.x - x) < 1 ? x : t.x
      const links = linksOf.get(child) ?? []
      out.push({
        id: `${child}:${f.parents.join('+')}`,
        childId: child,
        parentIds: f.parents,
        familyKey: f.key,
        path: draw({ points: [...path, [x, barY], [tx, barY], [tx, entryY(t)]], bands: [...bands, band] }),
        style: links.some((l) => l.kind === 'adopted') ? 'adopted' : links.some((l) => l.kind === 'foster') ? 'foster' : links.some((l) => l.kind === 'step') ? 'step' : links.some((l) => l.certainty === 'assumed') ? 'assumed' : 'solid',
        links,
        box,
        own: smooth ? draw({ points: [fork, [x, barY], [tx, barY], [tx, hitEndY(t)]], bands: [undefined, band] }) : `M${tx} ${barY}V${hitEndY(t)}`,
        tail: hitEndY(t) === entryY(t) ? '' : `M${tx} ${hitEndY(t)}V${entryY(t)}`,
        shared,
        group: `${f.key}@${g2.rank}`,
        childAt: [tx, entryY(t)],
        parentAt: path[0],
        barAt: smooth ? [tx, barY + down * h] : [tx, barY],
        groupAt: smooth ? [x, barY] : [(lo + hi) / 2, barY],
      })
    }
    return out
  }
}
