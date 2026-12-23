'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { hiddenByCollapse, descendantsOf, peopleInScope, subgraph, type Scope } from '@/lib/graph/select'
import type { Family } from '@/lib/kinship'
import type { ChartView } from '@/lib/ops/views'
import type { Graph } from '@/lib/types'
import { api } from '@/lib/client'
import { recordView } from '@/lib/view-undo'
import { sync } from '@/lib/sync'
import { qk } from '@/lib/query-keys'

const MAIN = 'main'

/** One query for the chart and the share settings. Live events invalidate it, so it can stay fresh for a while. */
export function useViews() {
  return useQuery({ queryKey: qk.views, queryFn: () => api<ChartView[]>('views'), staleTime: 5 * 60_000 })
}

/** Which part of the family is on the chart, and which cards stand where they were put by hand. */
export function useChartScope(graph: Graph | undefined, family: Family | undefined, focusId: string | null, onChanged: () => void, /** The same function from render to render: what is handed out here is kept in the app's context. */ t: (key: string) => string) {
  const qc = useQueryClient()
  const { data: views = [], isFetched, failureCount, fetchStatus } = useViews()
  const [activeId, setActiveId] = useState<string>(MAIN)
  const [scope, setScope] = useState<Scope>('all')
  const [rootId, setRootId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const active = views.find((v) => v.id === activeId)
  // Keep a pending undo above refetches, including the acknowledgement of the very drag it reverses.
  const [preview, setPreview] = useState<{ view: string; pins: Record<string, number> } | null>(null)
  const pins = useMemo(() => preview?.view === activeId ? preview.pins : active?.pins ?? {}, [active, activeId, preview])
  const previewUndo = useCallback((before: Record<string, number>) => {
    const next = { view: activeId, pins: before }
    setPreview(next)
    return () => setPreview((current) => current === next ? null : current)
  }, [activeId])
  const changed = useRef(onChanged)
  changed.current = onChanged

  const show = useCallback((next: { scope: Scope; rootId: string | null; collapsed?: string[]; viewId?: string }) => {
    setScope(next.scope)
    setRootId(next.rootId)
    setCollapsed(next.collapsed ?? [])
    setActiveId(next.viewId ?? MAIN)
    changed.current()
  }, [])

  const showAll = useCallback(() => show({ scope: 'all', rootId: null }), [show])
  // What a hand changes in this look goes to the screen's own undo list (lib/view-undo.ts); what the chart does by itself does not.
  const byHand = useCallback((next: { scope: Scope; rootId: string | null; collapsed?: string[]; viewId?: string }) => {
    const was = { scope, rootId, collapsed, viewId: activeId }
    recordView(t('Chart view'), () => show(was), () => show(next))
    show(next)
  }, [show, t, scope, rootId, collapsed, activeId])
  const byHandAll = useCallback(() => byHand({ scope: 'all', rootId: null }), [byHand])

  const shown = useMemo(() => {
    if (!graph || !family) return graph
    const inScope = scope !== 'all' && rootId && family.parents.has(rootId) ? peopleInScope(family, scope, rootId) : null
    const gone = hiddenByCollapse(family, collapsed)
    if (!inScope && !gone.size) return graph
    return subgraph(graph, (id) => (!inScope || inScope.has(id)) && !gone.has(id))
  }, [graph, family, scope, rootId, collapsed])

  /** How many people each collapsed card hides, for the button that brings them back. */
  const folded = useMemo(() => new Map(family ? collapsed.map((id) => [id, descendantsOf(family, id).size] as const) : []), [family, collapsed])

  // Someone found by search, or a link to a card, must not lead to a card that is not on the chart.
  useEffect(() => {
    if (focusId && shown && graph?.persons.some((p) => p.id === focusId) && !shown.persons.some((p) => p.id === focusId)) showAll()
  }, [focusId]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCollapse = useCallback((id: string) => {
    const was = collapsed
    const next = was.includes(id) ? was.filter((x) => x !== id) : [...was, id]
    recordView(t('Chart view'), () => { setCollapsed(was); changed.current() }, () => { setCollapsed(next); changed.current() })
    setCollapsed(next)
    changed.current()
  }, [t, collapsed])

  const refresh = () => qc.invalidateQueries({ queryKey: qk.views })

  /** Shown at once and saved behind the scenes, so the card does not jump back while the reply is on its way. */
  const pin = useCallback(async (personId: string, x: number | null, opts?: { quiet?: boolean }): Promise<string | null> => {
    setPreview(null)
    qc.setQueryData<ChartView[]>(qk.views, (list = []) => {
      const rest = list.filter((v) => v.id !== activeId)
      const row = list.find((v) => v.id === activeId) ?? { id: MAIN, name: '', scope: 'all' as Scope, focusId: null, collapsed: [], pins: {}, updatedAt: 0 }
      const next = { ...row.pins }
      if (x === null) delete next[personId]
      else next[personId] = x
      return [...rest, { ...row, pins: next }]
    })
    // Through the outbox (lib/sync): a card placed offline stays where it was put and is saved when the network returns.
    const answer = await sync.mutate('view', 'pin', { viewId: activeId, personId, x, ...(opts?.quiet ? { quiet: true } : {}) }, { key: `view:${activeId}` })
    refresh()
    qc.invalidateQueries({ queryKey: qk.history })
    if (answer.status === 'refused') throw new Error(answer.error)
    return answer.historyId ?? null
  }, [activeId]) // eslint-disable-line react-hooks/exhaustive-deps

  const clearPins = async () => {
    await sync.mutate('view', 'unpinAll', { viewId: activeId }, { key: `view:${activeId}` })
    await refresh()
  }
  const saveAs = async (name: string) => {
    const { id } = await api<{ id: string }>('views', { json: { name, scope, focusId: rootId, collapsed, pins } })
    await refresh()
    setActiveId(id)
  }
  const remove = async (id: string) => {
    await api(`views/${id}`, { method: 'DELETE' })
    await refresh()
    if (id === activeId) showAll()
  }
  const open = (v: ChartView) => byHand({ scope: v.scope, rootId: v.focusId, collapsed: v.collapsed, viewId: v.id })

  return { shown, pins, /** What is kept of the chart has come, or will not soon. */ known: isFetched || failureCount > 0 || fetchStatus === 'paused', scope, rootId, collapsed, folded, views: views.filter((v) => v.id !== MAIN), activeId, show: byHand, showAll: byHandAll, open, toggleCollapse, pin, previewUndo, clearPins, saveAs, remove }
}

export type ChartScope = ReturnType<typeof useChartScope>
