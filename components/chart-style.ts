'use client'
// The one place the chart's style comes from, for the screen and for printing: the look the archive chose
// (lib/chart-look.ts). Every view of the chart follows it.
import { CHART_LOOK } from '@/lib/release-flags'
import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/client'
import { chartStyleOf, DEFAULT_LOOK, type ChartLook } from '@/lib/chart-look'
import type { SheetStyle } from '@/lib/chart-sheet'
import type { ChartStyle } from '@/lib/graph/edge-paths'
import { qk } from '@/lib/query-keys'

/** The saved look. `first` is what the page came with, so the chart is never drawn in another look first. */
export function useChartLook(first?: ChartLook): ChartLook {
  const { data } = useQuery({ queryKey: qk.chartLook, queryFn: () => api<ChartLook>('chart-look'), enabled: CHART_LOOK, initialData: first, staleTime: Infinity })
  return data ?? DEFAULT_LOOK
}

const standardStyle: Partial<ChartStyle> = {}
export const useChartStyle = (first?: ChartLook): Partial<ChartStyle> => {
  const look = useChartLook(first)
  return CHART_LOOK ? chartStyleOf(look) : standardStyle
}

/** Saves a look for everyone; it is on the chart as soon as the server has it. */
export function useSaveChartLook() {
  const qc = useQueryClient()
  return useCallback(async (look: ChartLook) => {
    const saved = await api<ChartLook>('chart-look', { method: 'PUT', json: look })
    qc.setQueryData(qk.chartLook, saved)
  }, [qc])
}

/** What the chart lies on, for the element that is its ground (app/globals.css, .canvas). */
export const sheetProps = (sheet: SheetStyle | undefined) => (sheet ? { 'data-pattern': sheet.pattern, style: { '--sheet': sheet.paper, '--paper': sheet.paper, '--paper-dot': sheet.ink, ...(sheet.tile && { '--tile': `url(${sheet.tile.url})`, '--tile-side': `${sheet.tile.side}px` }) } as React.CSSProperties } : {})
