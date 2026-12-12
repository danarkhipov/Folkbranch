'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Layout } from '@/lib/graph/layout'
import { api, lastChangeId, useApp } from '@/lib/client'
import { useTieWrites } from './genogram-ties'
import { qk } from '@/lib/query-keys'

/** Open the relationship editor from a line. A shared bar selects all siblings from it; a tie selects that one tie. */
export function useLineSelection(layout: Layout, onPick: () => void, anchorForEdit?: (id: string) => () => void) {
  const app = useApp()
  const { t } = app
  const qc = useQueryClient()
  type Sel = { kind: 'edge' | 'union' | 'tie'; ids: string[]; ax: number; ay: number; opener: SVGPathElement | null }
  const [sel, setSel] = useState<Sel | null>(null)
  const linkbar = useRef<HTMLDivElement>(null)
  const [hoverIds, setHoverIds] = useState<string[]>([])
  const selIds = useMemo(() => new Set(sel?.ids ?? []), [sel])
  const selEdges = sel?.kind === 'edge' ? layout.edges.filter((e) => selIds.has(e.id)) : []
  const selUnion = sel?.kind === 'union' ? layout.unions.find((u) => u.id === sel.ids[0]) : undefined
  const selTie = sel?.kind === 'tie' ? app.graph.ties?.find((x) => x.id === sel.ids[0]) : undefined
  // The two people a family line joins, for “+ Relationship”: a couple, or one child and a parent.
  const tiePair = selUnion ? [selUnion.union.aId, selUnion.union.bId] as const
    : selEdges.length === 1 && selEdges[0].parentIds[0] ? [selEdges[0].parentIds[0], selEdges[0].childId] as const : undefined
  const ties = useTieWrites()
  const pick = (ev: React.MouseEvent<SVGPathElement> | React.KeyboardEvent<SVGPathElement>, kind: 'edge' | 'union' | 'tie', ids: string[], ax: number, ay: number) => {
    if (!app.canEdit) return
    ev.stopPropagation()
    onPick()
    setHoverIds([])
    const opener = ev.currentTarget.matches('[tabindex]') && (ev.type === 'keydown' || ('detail' in ev && ev.detail === 0)) ? ev.currentTarget : null
    setSel({ kind, ids, ax, ay, opener })
  }
  const removeSelected = async () => {
    if (!sel) return
    if (sel.kind === 'tie') {
      setSel(null)
      if (selTie) await ties.remove(selTie.id)
      return
    }
    const linkIds = selEdges.flatMap((e) => e.links.map((l) => l.id))
    const unionId = selUnion?.id
    setSel(null)
    try {
      if (unionId) await api(`relations/union/${unionId}`, { method: 'DELETE' })
      else await api('relations/remove', { json: { ids: linkIds } })
    } catch (e) {
      return app.notify(`${t('Could not save')}: ${(e as Error).message}`)
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
    const id = await lastChangeId()
    app.notify(t('Link removed_deleted'), [{ label: t('Undo'), run: async () => { await api(`history/${id}/undo`, { json: {} }); await qc.invalidateQueries() } }])
  }
  const patchSelected = async (patch: Record<string, string>) => {
    // The line's change re-lays the chart out: keep the person it belongs to (the child, or the first of a couple) where it is on the screen.
    const anchorId = selEdges[0]?.childId ?? selUnion?.union.aId
    const cancelAnchor = anchorId ? anchorForEdit?.(anchorId) : undefined
    const calls: Promise<unknown>[] = selEdges.flatMap((e) => e.links.map((l) => api(`relations/parent/${l.id}`, { method: 'PATCH', json: patch })))
    if (selUnion) calls.push(api(`relations/union/${selUnion.id}`, { method: 'PATCH', json: patch }))
    try {
      await Promise.all(calls)
    } catch (e) {
      cancelAnchor?.()
      app.notify(`${t('Could not save')}: ${(e as Error).message}`)
    }
    await qc.invalidateQueries({ queryKey: qk.graph })
    qc.invalidateQueries({ queryKey: qk.history })
  }
  const removeRef = useRef(removeSelected)
  removeRef.current = removeSelected
  useEffect(() => {
    if (!sel) return
    if (sel.opener) linkbar.current?.querySelector<HTMLButtonElement>('[role=combobox]')?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as Element).closest?.('input, textarea, select, [contenteditable=true], [role=listbox], [role=dialog]')) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && !e.repeat) {
        e.preventDefault()
        removeRef.current()
      }
      if (e.key === 'Escape') {
        if (linkbar.current?.contains(document.activeElement)) sel.opener?.focus({ preventScroll: true })
        setSel(null)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [sel])

  return { sel, setSel, selIds, selEdges, selUnion, selTie, tiePair, hoverIds, setHoverIds, pick, removeSelected, patchSelected, linkbar }
}
