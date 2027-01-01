import type { ParentLink, Union } from '../types'
import type { ResolvedChartStyle, YearAxis } from './edge-paths'
import type { OrderEdge } from './order'
import type { Box } from './visible'

export type LineStyle = 'solid' | 'adopted' | 'foster' | 'step' | 'assumed'
export interface CardPos { id: string; x: number; y: number; /** The spouse whose pin places this whole block. */ pinId?: string }
export interface UnionPos { hasChildren: boolean; id: string; union: Union; x: number; y: number; path: string; x1: number; x2: number; box: Box
  /** A point on a straight stretch of the line beside the dot, where an ended union is crossed out. */ endAt: [number, number]
  /** Where the line meets each of its two people, for the handles that move an end. */ ends: { id: string; x: number; y: number }[] }
export interface EdgePos { id: string; childId: string; parentIds: string[]; path: string; style: LineStyle; links: ParentLink[]; familyKey: string
  /** Around the whole bar with its trunk and all the siblings, so the shared part is never cut. */ box: Box
  /** The stretch that belongs to this child alone, from its bar down to it. */ own: string
  /** Where the line goes on under the estimated caption, to the point it enters the card: clickable below the cards, where the real caption is shorter than the estimate. */ tail: string
  /** The part shared with siblings: from the parents down to the bar, and the bar itself. */ shared: string
  /** Siblings hanging from one bar share a group. */ group: string
  /** Where the line meets the child, and where it leaves its parents: the handles that move an end. */ childAt: [number, number]
  parentAt: [number, number]
  barAt: [number, number]
  groupAt: [number, number] }
export interface Layout extends YearAxis {
  compact?: boolean
  cards: Map<string, CardPos>
  unions: UnionPos[]
  edges: EdgePos[]
  bounds: { x: number; y: number; w: number; h: number }
  /** How the lines were drawn, with every size worked out: the renderers take their widths from it. */
  style: ResolvedChartStyle
}

/** Dagre and the search for the best order take most of the time on a large family, and depend only on its shape, so editing a name reuses their answer. */
export interface Order {
  aligned?: number[][]; alternative?: Order; compact: boolean; key: string; rows: { key: string; slots: string[]; rank: number; x: number; width: number; birth: number }[][]; edges: OrderEdge[]
  /** Where the blocks of each row come to stand with nobody placed by hand, on the screen and on paper; found when first needed. */
  settled: { screen?: number[][]; paper?: number[][] }
}
