'use client'
// How this screen shows the chart: which way it runs, the groups lit and the path lit. Each change by hand can be taken
// back with Ctrl+Z (lib/view-undo.ts). Split from family-app.tsx.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { collator } from '@/lib/languages'
import { shownTags, type Graph, type Lang } from '@/lib/types'
import { recordView } from '@/lib/view-undo'
import { readStored, writeStored } from '@/lib/util/stored'
import type { CanvasHandle } from './graph-canvas'

export function useChartOptions({ canvas, graph, lang, t }: { canvas: RefObject<CanvasHandle | null>; graph: Graph | undefined; lang: Lang; t: (key: string) => string }) {
  // Nothing of the chart is drawn before the data comes, so reading this here cannot differ from the server's page.
  const [rootsBelow, setRootsBelow] = useState(() => readStored('chart-direction') !== 'down')
  const rootsBelowRef = useRef(rootsBelow)
  useEffect(() => { rootsBelowRef.current = rootsBelow }, [rootsBelow])
  const directChart = (next: boolean) => {
    setRootsBelow(next)
    writeStored('chart-direction', next ? 'up' : 'down')
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.current?.fit()))
  }
  // Turned over by hand: Ctrl+Z turns it back; the button does the same.
  const flipChart = () => { const was = rootsBelow; recordView(t('Flip the chart'), () => directChart(was), () => directChart(!was)); directChart(!was) }
  const [groups, setGroups] = useState<string[]>([])
  const pickGroups = (next: string[]) => { const was = groups; recordView(t('Groups'), () => setGroups(was), () => setGroups(next)); setGroups(next) }
  const allGroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of graph?.persons ?? []) for (const tag of shownTags(p.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    return [...counts].sort((a, b) => collator(lang).compare(a[0], b[0]))
  }, [graph, lang])
  const groupIds = useMemo(() => {
    const on = groups.filter((g) => allGroups.some(([name]) => name === g))
    return on.length ? new Set((graph?.persons ?? []).filter((p) => p.tags.some((tag) => on.includes(tag))).map((p) => p.id)) : null
  }, [groups, allGroups, graph])
  /** A path the assistant lit on the chart. */
  const [path, setPath] = useState<string[] | null>(null)
  return { rootsBelow, rootsBelowRef, directChart, flipChart, groups, pickGroups, allGroups, groupIds, path, setPath }
}
