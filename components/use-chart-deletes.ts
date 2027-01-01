'use client'
// Deleting a person, or the whole chart: asked first, and offered back. Split from family-app.tsx.
import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { apiMade, refreshAfter, useWrite, type AppCtx } from '@/lib/client'
import { sync } from '@/lib/sync'
import { EMPTY_TREE, personName, type Graph, type Person } from '@/lib/types'

export function useChartDeletes({ lookupsRef, graph, t, confirm, notify, undoEntry, focus, focusId }: {
  lookupsRef: MutableRefObject<{ byId?: Map<string, Person> } | null>; graph: Graph | undefined; t: (key: string) => string
  confirm: AppCtx['confirm']; notify: AppCtx['notify']; undoEntry: AppCtx['undoEntry']; focus: AppCtx['focus']; focusId: string | null
}) {
  const qc = useQueryClient()
  // Through the outbox (docs/UPDATE-SAFETY.md): kept on this device, sent when it can, and applied only to the card as it was seen
  // here; a card changed or linked meanwhile comes back as a question instead of being deleted blindly.
  const del = useWrite(async (id: string) => {
    const p = graph?.persons.find((x) => x.id === id)
    const links = graph ? graph.parentChild.filter((l) => l.parentId === id || l.childId === id).length + graph.unions.filter((u) => u.aId === id || u.bId === id).length + (graph.ties ?? []).filter((x) => x.aId === id || x.bId === id).length : undefined
    const answer = await sync.mutate('person', 'delete', { id, ...(p ? { seen: { updatedAt: p.updatedAt, links } } : {}) }, { key: `person:${id}` })
    if (answer.status === 'refused') throw Object.assign(new Error(answer.error ?? ''), { status: answer.httpStatus })
    return answer.result
  }, [], undefined, { outbox: true })

  const onDelete = async (id: string) => {
    const p = lookupsRef.current?.byId?.get(id)
    if (await confirm(t('Delete person «{name}»?').replace('{name}', () => (p && personName(p)) || t('Untitled')), t('Delete'), t('You can bring it back in History.'))) {
      await del.mutateAsync(id)
      if (focusId === id) focus(null)
    }
  }
  const clearChart = async () => {
    if (!(await confirm(t('Delete the whole chart?'), t('Delete everything'), t('All cards and links will be deleted. Photos stay. You can bring it back in History.')))) return
    try {
      const { historyId } = await apiMade('gedcom/import?mode=replace', { method: 'POST', body: EMPTY_TREE })
      await refreshAfter(qc)
      focus(null)
      notify(t('The chart is cleared'), historyId ? [{ label: t('Undo'), run: () => void undoEntry(historyId) }] : [])
    } catch (e) { notify((e as Error).message, [], true) }
  }
  // The app's context keeps the functions of an earlier render: they reach today's ones through here.
  const latest = useRef({ onDelete, clearChart })
  useEffect(() => { latest.current = { onDelete, clearChart } })
  const [commands] = useState(() => ({ deletePerson: (id: string) => void latest.current.onDelete(id), clearAll: () => void latest.current.clearChart() }))
  return { commands }
}
