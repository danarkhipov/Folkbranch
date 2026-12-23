// The drawing of an exported chart, the same in the worker and on the page. Everything that needs the page (portraits,
// names, uploaded icons) comes ready in the job.
import { chartToImage, type EncodedChart, type ImageInput } from '../chart-image'
import { chartToSvg, type SvgInput } from '../chart-svg'
import { chartToPdf, type PrintInput } from '../print-chart'
import { chartToSheets, type PaperInput } from '../chart-paper'

type Given = 'onProgress' | 'onEncode' | 'onSave' | 'pace' | 'portrait' | 'createCanvas'

export type RenderJob =
  | { kind: 'picture'; input: Omit<ImageInput, Given>; portraits: Map<string, CanvasImageSource> }
  | { kind: 'pdf'; input: Omit<PrintInput, Given | 'sheetLabel'>; sheetLabels: string[]; portraits: Map<string, string> }
  | { kind: 'svg'; input: Omit<SvgInput, Given>; portraits: Map<string, string> }
  /** The printed sheets as a picture, for the preview. */
  | { kind: 'sheets'; input: Omit<PaperInput, Given>; portraits: Map<string, CanvasImageSource> }

export interface RenderResult { blob: Blob; mime?: EncodedChart['mime']; extension?: EncodedChart['extension'] }
/** `draw`: so many cards or sheets out of all; `compress`: the finished drawing is being packed into its file. */
export type RenderPhase = (phase: 'draw' | 'compress', done?: number, total?: number) => void

export async function runRender(job: RenderJob, on: RenderPhase, pace?: () => Promise<void>, createCanvas?: () => OffscreenCanvas): Promise<RenderResult> {
  const progress = (done: number, total: number) => on('draw', done, total)
  const compress = () => on('compress')
  if (job.kind === 'picture') {
    return chartToImage({ ...job.input, pace, createCanvas, onProgress: progress, onEncode: compress, portrait: (p) => job.portraits.get(p.id) })
  }
  if (job.kind === 'sheets') {
    return chartToSheets({ ...job.input, pace, createCanvas, onProgress: progress, portrait: (p) => job.portraits.get(p.id) })
  }
  if (job.kind === 'pdf') {
    const bytes = await chartToPdf({ ...job.input, sheetLabel: (sheet) => job.sheetLabels[sheet - 1] ?? '', pace, onProgress: progress, onSave: compress, portrait: (p) => job.portraits.get(p.id) })
    return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }) }
  }
  const svg = await chartToSvg({ ...job.input, pace, onProgress: progress, portrait: (p) => job.portraits.get(p.id) })
  return { blob: new Blob([svg], { type: 'image/svg+xml' }) }
}
