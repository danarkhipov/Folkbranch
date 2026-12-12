'use client'
import { useMemo, useSyncExternalStore } from 'react'
import type { Graph } from '../types'
import { sync } from './index'
import { applyPending } from './overlay'

/** The ids of records this device deleted and the server has not confirmed yet (shown as gone meanwhile). */
export function usePendingIds(entity: string, op: string) {
  const version = useSyncExternalStore(sync.status.subscribe, sync.status.version, sync.status.version)
  return useMemo(() => new Set(version >= 0 ? sync.pending().filter((m) => m.entity === entity && m.op === op).map((m) => String(m.payload.id)) : []), [entity, op, version])
}

/** What the one indicator shows, kept current. */
export function useSyncStatus() {
  return useSyncExternalStore(sync.status.subscribe, sync.status.get, sync.status.get)
}

/**
 * The graph with this device's unsent changes on top. A change the server has just applied stays on top until the graph read
 * after it arrives, so a field never flicks back to its old value between the answer and the next read.
 */
export function useGraphWithPending(graph: Graph | undefined, readAt: number) {
  const version = useSyncExternalStore(sync.status.subscribe, sync.status.version, sync.status.version)
  return useMemo(() => (graph && version >= 0 ? applyPending(graph, sync.shown(readAt)) : graph), [graph, readAt, version])
}
