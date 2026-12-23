// The printed pages as a picture, for the preview of the print window: every sheet side by side in its row and column,
// each with its margins, cut marks, key, title block and label where lib/print-chart.ts puts them. The chart on them is
// drawn by the same code as the exported picture (lib/chart-image.ts), so faces, names and colours are the file's.
import { FIRST, SECOND } from './brand'
import { drawChart, drawLegendOps, drawSheet, encodeChartCanvas, type ChartDrawing, type DrawingView, type EncodedChart } from './chart-image'
import { AVATAR, COLORS } from './chart-style'
import type { SheetStyle } from './chart-sheet'
import type { PrintPlan } from './graph/print-plan'
import type { LaidOutLegend } from './legend-layout'
import { META_PT, TITLE_PT } from './print-legend'
import { loadPrintFonts } from './print-fonts'

/** The space between two sheets on the drawing, in points. */
export const SHEET_GAP = 14

/** How large all the sheets are together, in points, each in its row and column (an empty sheet leaves its place empty). */
export function sheetsBox(plan: PrintPlan) {
  const cols = Math.max(1, ...plan.sheets.map((s) => s.col + 1)), rows = Math.max(1, ...plan.sheets.map((s) => s.row + 1))
  return { w: cols * plan.widthPt + (cols - 1) * SHEET_GAP, h: rows * plan.heightPt + (rows - 1) * SHEET_GAP }
}

export interface PaperInput extends Omit<ChartDrawing, 'portraitPx' | 'paper' | 'hair' | 'only' | 'later'> {
  plan: PrintPlan
  /** The family's name at the foot of a single sheet. */
  title: string
  /** What each of many sheets is, at its foot. */
  sheetLabels: string[]
  legend?: LaidOutLegend | null
  legendBox?: { x: number; y: number; w: number; h: number } | null
  legendOn?: 'every' | 'first'
  block?: { name: string; meta: string; scale: number } | null
  /** The archive's own paper behind the chart, when it is wanted on the page. */
  sheet?: SheetStyle
  /** Pixels to a point of the page. */
  scale: number
  /** Only this part of the sheets (in points from their top left corner), drawn at `scale`: the preview looked at closely. */
  view?: DrawingView
  createCanvas?: () => HTMLCanvasElement | OffscreenCanvas
}

export async function chartToSheets({ plan, title, sheetLabels, legend, legendBox, legendOn = 'every', block, sheet: ground, scale, view, createCanvas = () => document.createElement('canvas'), onProgress, pace, ...chart }: PaperInput): Promise<EncodedChart> {
  await loadPrintFonts()
  const box = sheetsBox(plan)
  const canvas = createCanvas()
  canvas.width = view ? Math.max(1, Math.round(view.w * scale)) : Math.ceil(box.w * scale)
  canvas.height = view ? Math.max(1, Math.round(view.h * scale)) : Math.ceil(box.h * scale)
  const x = canvas.getContext('2d') as CanvasRenderingContext2D | null
  if (!x) throw new Error('too-large')
  x.setTransform(scale, 0, 0, scale, view ? -view.x * scale : 0, view ? -view.y * scale : 0)
  const s = plan.scale, total = plan.sheets.length
  for (const [index, sheet] of plan.sheets.entries()) {
    x.save()
    x.translate(sheet.col * (plan.widthPt + SHEET_GAP), sheet.row * (plan.heightPt + SHEET_GAP))
    x.fillStyle = '#fff'
    x.fillRect(0, 0, plan.widthPt, plan.heightPt)
    if (ground) { x.save(); x.beginPath(); x.rect(0, 0, plan.widthPt, plan.heightPt); x.clip(); x.scale(s, s); await drawSheet(x, ground, 0, 0, plan.widthPt / s, plan.heightPt / s); x.restore() }
    x.strokeStyle = '#cfc6b2'; x.lineWidth = 1 / scale
    x.strokeRect(0, 0, plan.widthPt, plan.heightPt)

    const ox = plan.area.x - sheet.x0 * s, oy = plan.area.y - sheet.y0 * s
    const left = ox + sheet.x0 * s, right = ox + sheet.x1 * s, top = oy + sheet.y0 * s, bottom = oy + sheet.y1 * s
    const later: (() => void)[] = []
    x.save()
    x.beginPath(); x.rect(left, top, right - left, bottom - top); x.clip()
    x.translate(ox, oy); x.scale(s, s)
    await drawChart(x, {
      ...chart, pace, later, paper: ground?.paper ?? '#ffffff', hair: 0.35 / s, portraitPx: Math.ceil(2 * AVATAR * s * scale),
      only: (c) => c.x >= sheet.x0 && c.x < sheet.x1 && c.y >= sheet.y0 - 1 && c.y < sheet.y1,
      // One sheet counts its cards; many sheets count the sheets.
      onProgress: total === 1 ? onProgress : undefined,
    })
    x.restore()
    x.save()
    x.translate(ox, oy); x.scale(s, s)
    for (const draw of later) draw()
    x.restore()

    if (legend && legendBox && (legendOn === 'every' || index === 0)) drawLegendOps(x, legend, legendBox.x, legendBox.y)
    if (block) {
      const t = TITLE_PT * block.scale, m = META_PT * block.scale
      x.fillStyle = COLORS.ink; x.font = `600 ${t}px "FB Serif"`
      x.fillText(block.name, plan.marginPt, plan.marginPt + t)
      x.fillStyle = COLORS.soft; x.font = `${m}px "FB Sans"`
      x.fillText(block.meta, plan.marginPt, plan.marginPt + t * 1.25 + m * 1.2)
    }
    const one = total === 1, mark = one ? 16 : 10, size = one ? 12 : 7, at = plan.marginPt / 3
    x.save()
    x.translate(plan.marginPt, plan.heightPt - at - mark * 0.8); x.scale(mark / 64, mark / 64)
    x.fillStyle = COLORS.ink; x.fill(new Path2D(FIRST))
    x.fillStyle = COLORS.accent; x.fill(new Path2D(SECOND))
    x.restore()
    x.fillStyle = one ? COLORS.ink : COLORS.soft
    x.font = one ? `600 ${size}px "FB Serif"` : `${size}px "FB Sans"`
    x.fillText(one ? title : sheetLabels[index] ?? '', plan.marginPt + mark + 5, plan.heightPt - at)
    if (total > 1) {
      const tick = 8
      x.strokeStyle = COLORS.soft; x.lineWidth = Math.max(0.3, 0.6 / scale)
      x.beginPath()
      for (const [cx, cy] of [[left, top], [right, top], [left, bottom], [right, bottom]] as const) {
        x.moveTo(cx - tick, cy); x.lineTo(cx + tick, cy); x.moveTo(cx, cy - tick); x.lineTo(cx, cy + tick)
      }
      x.stroke()
    }
    x.restore()
    if (total > 1) onProgress?.(index + 1, total)
    await pace?.()
  }
  return encodeChartCanvas(canvas, 'png')
}
