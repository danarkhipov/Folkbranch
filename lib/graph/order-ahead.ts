// The slow part of laying out a family (nine tenths of it on a thousand people) is the search for the order of its rows. For
// the opening of the app it is done in a worker, so the page stays free while the loader turns; the page then lays the family
// out from the answer. Where there is no worker to be had (an old browser, no connection: the app's service worker keeps no
// worker's script) the layout does the search itself, as it does after every edit.
import { adoptOrder, type Order, type OrderInput } from './layout'
import type { Graph } from '../types'

/** A worker that has not answered in this long is given up on: the page does the work itself. */
const ANSWER_MS = 6000

let waiting: Worker | null = null

/** Asks for the worker's script, so that it comes while the archive does. Browser only. */
export function startOrderWorker() {
  if (waiting || typeof Worker === 'undefined' || navigator.onLine === false) return
  try {
    waiting = process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD === 'demo'
      ? new Worker(process.env.NEXT_PUBLIC_DEMO_ORDER_WORKER_JS ?? '/browser-demo/order.worker.js', { type: 'module' })
      : new Worker(new URL('./order.worker.ts', import.meta.url), { type: 'module' })
    // A script that does not come says so once, maybe before there is a question.
    const asked = waiting
    asked.onerror = (e) => { e.preventDefault(); if (waiting === asked) waiting = null }
  } catch { waiting = null }
}

/** Has the order of this family ready for layoutFamily. Resolves in any case. */
export function orderAhead(g: Graph, pins: Record<string, number>, signal: AbortSignal) {
  startOrderWorker()
  const worker = waiting
  waiting = null
  if (!worker || !g.persons.length) { worker?.terminate(); return Promise.resolve() }
  return new Promise<void>((resolve) => {
    const end = () => { clearTimeout(timer); signal.removeEventListener('abort', end); worker.terminate(); resolve() }
    const timer = setTimeout(end, g.persons.length >= 2000 ? 30000 : ANSWER_MS)
    signal.addEventListener('abort', end, { once: true })
    worker.onerror = (e) => { e.preventDefault(); end() }
    worker.onmessage = (e: MessageEvent<Order | null>) => { adoptOrder(e.data); end() }
    // Only what the order depends on: no name or note is copied.
    const input: OrderInput = {
      pins,
      persons: g.persons.map(({ id, sex, birthYear }) => ({ id, sex, birthYear })),
      parentChild: g.parentChild.map(({ parentId, childId }) => ({ parentId, childId })),
      unions: g.unions.map(({ aId, bId }) => ({ aId, bId })),
    }
    worker.postMessage(input)
  })
}
