'use client'
// The preview: the file in small, made by the code that makes the file (a new job for every change that shows), and
// where the page, the chart and the key stand in it, for the checks.
import { useEffect, useMemo, useRef } from 'react'
import { useApp } from '@/lib/client'
import { AVATAR_CY, CARD_H } from '@/lib/graph/layout'
import { AIR, HEADER, imageBox, imageScale, MARGIN } from '@/lib/chart-image'
import { sheetsBox } from '@/lib/chart-paper'
import type { PortraitCache } from '@/lib/export/portrait-cache'
import type { PrintMarks } from '@/lib/chart-style'
import { loadChartExport, type usePrintExport } from './print-export'
import type { PreviewJob } from './print-preview'
import type { PrintModel, PrintOptions } from './print-types'

export function usePrintPreview({ options, model, partName, made }: { options: PrintOptions; model: PrintModel; partName: string; made: ReturnType<typeof usePrintExport> }) {
  const { familyName, t, lang } = useApp()
  const { mode, placement, dpi, background, backgroundColor, texture, imageType, encodeQuality, sheetLegend, layers } = options
  const { openedAt, printed, chartStyle, pageSheet, pictureSheet, ties, layout, marks, x, y, w, h, block, compute, planned, plan, legend } = model
  const { sheetLabels, pictureInput } = made
  // The preview: the file in small, made by the code that makes the file. A new job for every change that shows.
  const faces = useRef<PortraitCache | null>(null)
  useEffect(() => () => { faces.current?.clear(); faces.current = null }, [])
  const job = useMemo((): PreviewJob => {
    const run = async (signal: AbortSignal, chart: (readied: PrintMarks, next: ReturnType<typeof compute>) => Parameters<Awaited<ReturnType<typeof loadChartExport>>[0]['exportChart']>[0]) => {
      const [{ exportChart, createPortraitCache }, { readyMarks }] = await loadChartExport()
      const readied = await readyMarks(marks)
      const result = await exportChart(chart(readied, compute(readied, placement)), { photos: layers.photos, signal, onPhase: () => undefined, cache: faces.current ??= createPortraitCache() })
      return result.blob
    }
    if (mode === 'image') {
      const size = planned.picture ?? { width: w, height: h }
      const full = imageBox(size.width, size.height)
      return {
        of: [printed, mode], width: full.w, height: full.h, maxScale: imageScale(size.width, size.height, dpi / 100), transparent: background === 'none' && imageType !== 'jpeg',
        draw: (scale, signal, view) => run(signal, (readied, next) => ({ kind: 'picture', input: { ...pictureInput(readied, next, openedAt), scale, view } })),
      }
    }
    const full = sheetsBox(plan)
    return {
      of: [printed, mode], width: full.w, height: full.h, maxScale: 6,
      draw: (scale, signal, view) => run(signal, (readied, next) => {
        const sheets = next.print?.plan ?? plan
        return { kind: 'sheets', input: { layout, persons: printed.persons, plan: sheets, title: partName ? `${familyName}. ${partName}` : familyName, sheetLabels: sheetLabels(sheets), hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, legendOn: sheetLegend, block, dates: layers.dates, sheet: pageSheet, scale, view } }
      }),
    }
    // `planned` stands for the layout, the key and the paper; the rest is what else the drawing is made of.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, pageSheet, pictureSheet, planned, plan, marks, ties, layout, printed, block, sheetLegend, partName, familyName, lang, layers.photos, layers.dates, dpi, background, backgroundColor, texture, imageType, encodeQuality])

  // Where the page, the chart and the key stand, in the page's own units (the first sheet when there are many).
  const geometry = useMemo(() => {
    const cards = [...layout.cards.values()]
    let page: number[], at: (cx: number, cy: number) => [number, number], key: number[] | null = null, drawn = cards
    if (mode === 'image') {
      const pp = planned.picture
      const size = pp ?? { width: w, height: h, chartAt: { x: 0, y: 0 } }
      const full = imageBox(size.width, size.height)
      page = [full.w, full.h]
      at = (cx, cy) => [MARGIN + size.chartAt.x + cx - x, MARGIN + HEADER + AIR + size.chartAt.y + cy - y]
      if (pp?.legendBox) key = [MARGIN + pp.legendBox.x, MARGIN + HEADER + AIR + pp.legendBox.y, pp.legendBox.w, pp.legendBox.h]
    } else {
      const sheet = plan.sheets[0]
      page = [plan.widthPt, plan.heightPt]
      at = (cx, cy) => [plan.area.x + (cx - (sheet?.x0 ?? 0)) * plan.scale, plan.area.y + (cy - (sheet?.y0 ?? 0)) * plan.scale]
      if (sheet && plan.sheets.length > 1) drawn = cards.filter((c) => c.x >= sheet.x0 && c.x < sheet.x1 && c.y >= sheet.y0 - 1 && c.y < sheet.y1)
      const box = planned.print?.legendBox
      if (planned.print?.legend && box) key = [box.x, box.y, box.w, box.h]
    }
    const rects = drawn.map((c) => [...at(c.x - 40, c.y + AVATAR_CY - 33), ...at(c.x + 40, c.y + CARD_H - 30)])
    const round = (v: number[]) => v.map((n) => Math.round(n * 10) / 10)
    const chart = rects.length ? [Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])), Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3]))] : null
    const keyBox = key && [key[0], key[1], key[0] + key[2], key[1] + key[3]]
    return JSON.stringify({
      page: round(page), chart: chart && round(chart), key: keyBox && round(keyBox), title: !!block, sheets: mode === 'sheets' ? plan.sheets.length : 1,
      markers: legend?.ops.filter((o) => o.k === 'marker').length ?? 0,
      words: legend?.ops.flatMap((o) => (o.k === 'text' ? [o.text] : [])) ?? [],
      cardsUnderKey: keyBox ? rects.filter((r) => r[2] > keyBox[0] && r[0] < keyBox[2] && r[3] > keyBox[1] && r[1] < keyBox[3]).length : 0,
      background: mode === 'image' ? (background === 'paper' ? chartStyle.sheet?.paper ?? '#fbf8f1' : background === 'color' ? backgroundColor : background === 'none' && imageType !== 'jpeg' ? 'none' : '#fff') : '#fff',
    })
  }, [mode, planned, plan, legend, block, layout, x, y, w, h, background, backgroundColor, imageType, chartStyle])
  return { job, geometry }
}
