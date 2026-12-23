// Sends a drawing to its worker, or draws it here in small pieces when there is no worker to be had: an old browser, or no
// connection (the app's service worker never keeps a worker's script, so without a line only the page's own code is there).
import type { RenderJob, RenderPhase, RenderResult } from './render-jobs'
import { pacer } from './pace'
import { ExportCancelled } from './progress'
import { importRetry } from '../import-retry'

export type FromRender =
  | { type: 'ready'; picture: boolean }
  | { type: 'phase'; phase: 'draw' | 'compress'; done?: number; total?: number }
  | { type: 'done'; result: RenderResult }
  | { type: 'error'; message: string }

/** The drawing code on the page. Also fetched ahead for use without a connection (print-dialog), from here so the files match. */
export const loadRenderJobs = () => importRetry(() => import('./render-jobs'))

/** A worker whose code does not come in this long is given up on. */
const READY_MS = 60_000

const newWorker = () => (process.env.NEXT_PUBLIC_FOLKBRANCH_BUILD === 'demo'
  ? new Worker(process.env.NEXT_PUBLIC_DEMO_RENDER_WORKER_JS ?? '/browser-demo/render.worker.js', { type: 'module' })
  : new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }))

/** Starts a drawing worker and lets it go, so its files are here before the first drawing: they come one after another. */
export function warmRender(): Promise<void> {
  if (typeof Worker === 'undefined' || navigator.onLine === false) return Promise.resolve()
  return new Promise((resolve) => {
    let worker: Worker
    try { worker = newWorker() } catch { return resolve() }
    const end = () => { clearTimeout(timer); worker.terminate(); resolve() }
    const timer = setTimeout(end, READY_MS)
    worker.onerror = (event) => { event.preventDefault(); end() }
    worker.onmessage = end
  })
}

/** The job in a worker; null when no worker can do it, and then nothing of the job was sent. */
function inWorker(job: RenderJob, on: RenderPhase, signal: AbortSignal): Promise<RenderResult | null> {
  if (typeof Worker === 'undefined' || navigator.onLine === false) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    let worker: Worker
    try { worker = newWorker() } catch { return resolve(null) }
    let sent = false
    const end = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); worker.terminate() }
    const abort = () => { end(); reject(new ExportCancelled()) }
    const giveUp = () => { end(); if (sent) reject(new Error('out-of-room')); else resolve(null) }
    const timer = setTimeout(giveUp, READY_MS)
    signal.addEventListener('abort', abort, { once: true })
    // Before the job is sent: its code did not come. After: the browser ran out of room for it.
    worker.onerror = (event) => { event.preventDefault(); giveUp() }
    worker.onmessage = ({ data }: MessageEvent<FromRender>) => {
      if (data.type === 'ready') {
        clearTimeout(timer)
        // A drawing on a canvas needs a worker that can draw one; the files do not.
        if ((job.kind === 'picture' || job.kind === 'sheets') && !data.picture) { end(); resolve(null); return }
        sent = true
        // Portraits are handed over, not copied: a browser takes a second to copy a thousand of them, and the page stands still.
        const handed = job.kind === 'picture' || job.kind === 'sheets' ? [...job.portraits.values()].filter((v): v is ImageBitmap => typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap) : []
        try { worker.postMessage(job, handed) } catch { sent = false; giveUp() }
      } else if (data.type === 'phase') on(data.phase, data.done, data.total)
      else if (data.type === 'done') { end(); resolve(data.result) }
      else { end(); reject(new Error(data.message)) }
    }
  })
}

export async function render(job: RenderJob, on: RenderPhase, signal: AbortSignal): Promise<RenderResult> {
  if (signal.aborted) throw new ExportCancelled()
  const done = await inWorker(job, on, signal)
  if (done) return done
  const { runRender } = await loadRenderJobs()
  const result = await runRender(job, on, pacer(signal))
  if (signal.aborted) throw new ExportCancelled()
  return result
}
