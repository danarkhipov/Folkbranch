// The layouts kept between calls: the chart's own, the order a worker found, and a preview laid out beside them.
import type { Graph, ParentLink, Person, Union } from '../../types'
import type { ChartStyle } from '../edge-paths'
import type { Layout, Order } from '../layout-types'
import { layoutFamily } from './family'
import { keepOrder, keptOrder } from './rows'

/** What the order depends on: the shape of the family, and the cards put in a row by hand. No name, no date, no language. */
export interface OrderInput { persons: Pick<Person, 'id' | 'sex' | 'birthYear'>[]; parentChild: Pick<ParentLink, 'parentId' | 'childId'>[]; unions: Pick<Union, 'aId' | 'bId'>[]; pins: Record<string, number> }
/** The order layoutFamily would find for itself, worked out elsewhere (order.worker.ts) … */
export function findOrder({ pins, ...shape }: OrderInput): Order | null {
  layoutFamily(shape as Graph, { pins })
  return keptOrder()
}
/** … and handed to it. Used only while the family laid out is still the one it was found for (its key says so). */
export function adoptOrder(order: Order | null) { if (order) keepOrder(order) }

let lastChart: { g: Graph; rootsBelow: boolean; pins: Record<string, number>; style?: Partial<ChartStyle>; layout: Layout } | null = null
/** The layout of the chart on the screen, the last one kept: the opening works it out in a task of its own, ahead of drawing it. */
export function chartLayout(g: Graph, rootsBelow: boolean, pins: Record<string, number>, style?: Partial<ChartStyle>): Layout {
  if (lastChart?.g !== g || lastChart.rootsBelow !== rootsBelow || lastChart.pins !== pins || lastChart.style !== style) lastChart = { g, rootsBelow, pins, style, layout: layoutFamily(g, { rootsBelow, pins, style }, lastChart && lastChart.rootsBelow === rootsBelow && !Object.keys(lastChart.pins).length ? lastChart.layout : undefined) }
  return lastChart.layout
}

/** Lays out another family beside the open one (a preview): the order found for the open chart stays at hand. */
export function layoutAside(g: Graph, options: Parameters<typeof layoutFamily>[1]): Layout {
  const kept = keptOrder()
  try { return layoutFamily(g, options) } finally { keepOrder(kept) }
}
