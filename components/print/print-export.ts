'use client'
// Making the file: what saving needs is fetched when asked for, the key laid out with the marker pictures, then the PDF,
// SVG or picture written, saved or handed to the share menu.
import { useApp, useDates } from '@/lib/client'
import { saveBlob } from '@/lib/util/download'
import { importRetry } from '@/lib/import-retry'
import { isStaleChunk } from '@/lib/sync/version'
import type { ExportStep, ExportStore } from '@/lib/export/progress'
import type { ChartPhase } from '@/lib/export/chart'
import { painted } from '@/lib/export/pace'
import type { PrintMarks } from '@/lib/chart-style'
import type { PrintModel, PrintOptions } from './print-types'

// What saving needs, fetched when it is asked for; and by the preparation for use without a connection (lazy.tsx), which
// calls this from here so that it fetches the very files these buttons will.
export const loadChartExport = () => importRetry(() => Promise.all([import('@/lib/export/chart'), import('@/lib/print-marks')]))

export interface ExportInput { store: ExportStore; options: PrintOptions; model: PrintModel; partName: string }

export function usePrintExport({ store, options, model, partName }: ExportInput) {
  const { t, familyName } = useApp()
  const fmt = useDates()
  const { mode, fileType, sheet, placement, dpi, imageType, background, backgroundColor, texture, encodeQuality, sheetLegend, layers } = options
  const { printed, pictureSheet, pageSheet, ties, layout, marks, counted, paperName, block, compute, plan } = model
  const many = () => `${t('Laying out the chart')}: ${counted}…`
  const sheetLabels = (sheets: typeof plan) => sheets.sheets.map((one, i) => `${familyName}. ${t('Page_sheet')} ${i + 1} ${t('of')} ${sheets.sheets.length}, ${t('row')} ${one.row + 1}, ${t('place')} ${one.col + 1}`)
  const onPhase = (step: (s: ExportStep) => void, picture: boolean) => (phase: ChartPhase, done?: number, total?: number) => step(
    phase === 'portraits' ? { label: t('Drawing portraits'), done, total }
      : phase === 'load' ? { label: t('Getting ready…') }
      : phase === 'draw' ? { label: !picture && mode === 'sheets' ? t('Drawing the sheets') : t('Drawing the chart'), done, total }
        : { label: picture ? t('Compressing the picture…') : t('Compressing the file…') })
  const reason = (picture: boolean) => (e: unknown) => {
    const said = (e as Error).message
    if (isStaleChunk(e)) return t('This did not load. Check the connection.')
    if (picture && (said === 'too-large' || said === 'out-of-room')) return t('The chart is too large for one picture. Take one branch under “What to include”, or save a PDF.')
    return said === 'out-of-room' ? t('The browser ran out of memory. Take one branch under “What to include”.') : said
  }
  /** What both formats start with: the step shown, then the key laid out with the marker pictures in place. */
  const prepare = async (step: (s: ExportStep) => void) => {
    step({ label: many() })
    const [{ exportChart }, { readyMarks }] = await loadChartExport()
    const readied = await readyMarks(marks)
    // Laying out holds the page: the words are on the screen first.
    await painted()
    return { exportChart, readied, next: compute(readied, placement) }
  }

  const save = () => store.run(async ({ signal, step }) => {
    const { exportChart, readied, next } = await prepare(step)
    const svg = mode === 'one' && fileType === 'svg'
    const title = partName ? `${familyName}. ${partName}` : familyName
    const sheets = next.print?.plan ?? plan
    const common = { layout, persons: printed.persons, plan: sheets, title, hiddenLabel: t('Living relative'), marks: readied, ties, legend: next.print?.legend, legendBox: next.print?.legendBox, block, dates: layers.dates, sheet: pageSheet }
    const { blob } = await exportChart(svg ? { kind: 'svg', input: common } : {
      kind: 'pdf', input: { ...common, legendOn: sheetLegend },
      sheetLabels: sheetLabels(sheets),
    }, { photos: layers.photos, signal, onPhase: onPhase(step, false) })
    const name = svg ? `${familyName}-${paperName}.svg` : `${familyName}-${mode === 'one' ? paperName : `${sheet}-${sheets.sheets.length}`}.pdf`
    saveBlob(blob, name)
    return { name, bytes: blob.size }
  }, { key: 'file', first: { label: many() }, reason: reason(false) })

  const pictureInput = (readied: PrintMarks, next: ReturnType<typeof compute>, at: number) => ({
    layout, persons: printed.persons, title: familyName, subtitle: [partName || t('Family tree'), counted, fmt.moment(at)].join(' · '), hiddenLabel: t('Living relative'), madeWith: t('Made with Folkbranch'), marks: readied, ties, plan: next.picture ?? undefined, wanted: dpi / 100, background: imageType === 'jpeg' && background === 'none' ? 'white' as const : background, backgroundColor, sheet: pictureSheet, texture, format: imageType, quality: encodeQuality / 100, dates: layers.dates,
  })
  const picture = (share: boolean) => store.run(async ({ signal, step }) => {
    const { exportChart, readied, next } = await prepare(step)
    const result = await exportChart({ kind: 'picture', input: pictureInput(readied, next, Date.now()) }, { photos: layers.photos, signal, onPhase: onPhase(step, true) })
    const file = new File([result.blob], `${partName ? `${familyName} - ${partName}` : familyName}.${result.extension}`.replace(/[\\/:*?"<>|]/g, ''), { type: result.mime })
    const made = { name: file.name, bytes: file.size }
    if (!share) {
      saveBlob(file, file.name)
      return made
    }
    // The share menu opens only soon after a tap: after a long drawing the browser refuses, and the person taps once more.
    const send = () => navigator.share({ files: [file], title: familyName })
    step({ label: t('Opening the share menu…') }, { cancellable: false })
    try {
      await send()
      return made
    } catch (e) {
      if (!['AbortError', 'NotAllowedError'].includes((e as Error).name)) throw e
      return { ...made, action: { label: t('Send'), run: () => send().catch((x: Error) => { if (x.name !== 'AbortError') saveBlob(file, file.name) }) } }
    }
  }, { key: share ? 'share' : 'picture', first: { label: many() }, reason: reason(true) })
  return { many, sheetLabels, pictureInput, save, picture }
}
