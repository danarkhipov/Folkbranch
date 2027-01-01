// The chart's layout: where every card and line of a family stands. The one entry of this folder (README.md).
export { layoutFamily, type LayoutOptions } from './family'
export { adoptOrder, chartLayout, findOrder, layoutAside, type OrderInput } from './cache'
export { withBirthRanges } from '../row-years'
export { cardBox } from './spacing'
export type { CardPos, EdgePos, Layout, LineStyle, Order, UnionPos } from '../layout-types'
export { AVATAR_CY, CARD_H, CARD_W, PITCH } from '../metrics'
export { DEFAULT_CHART_STYLE, resolveChartStyle, type ChartStyle, type LineKind, type ResolvedChartStyle } from '../edge-paths'
