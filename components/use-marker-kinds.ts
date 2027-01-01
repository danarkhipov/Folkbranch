'use client'
// The chart only needs the catalogue and its labels. Keep the editor and icon picker out of its initial imports.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, useT } from '@/lib/client'
import { chartMarks, type MarkerFilter, catalogueCategory, markerKinds, OWN_CATEGORY, type MarkerKind, type MarkerKindRow } from '@/lib/genogram'
import { qk } from '@/lib/query-keys'

/** The kinds this archive uses, as this person may know them, and whether the owner offers identity markers. */
export function useMarkerKinds() {
  const { data: rows } = useQuery({ queryKey: qk.markerKinds, queryFn: () => api<MarkerKindRow[]>('marker-kinds') })
  const { data: setting } = useQuery({ queryKey: qk.genogram, queryFn: () => api<{ identity: boolean }>('genogram') })
  return useMemo(() => {
    const kinds = markerKinds(rows ?? [])
    return { kinds, byId: new Map(kinds.map((k) => [k.id, k])), identity: !!setting?.identity, rows: rows ?? [], ready: !!rows }
  }, [rows, setting])
}

/** A kind's name, description and category in words: the catalogue's translated, the archive's own as typed. */
export const markerWords = (t: (phrase: string) => string) => ({
  label: (k: MarkerKind) => (k.builtin ? t(k.label) : k.label),
  description: (k: MarkerKind) => (k.builtin ? t(k.description) : k.description),
  category: (id: string) => { const c = catalogueCategory(id); return c ? t(c.label) : id === OWN_CATEGORY ? t('Own markers') : id },
})
export function useMarkerWords() {
  const t = useT()
  return useMemo(() => markerWords(t), [t])
}

/** All family views use the same catalogue and category exclusions. */
export function useChartMarks(persons: Parameters<typeof chartMarks>[0], { markers, hidden }: MarkerFilter) {
  const { byId } = useMarkerKinds()
  return useMemo(() => chartMarks(persons, byId, { markers, hidden }), [persons, byId, markers, hidden])
}
