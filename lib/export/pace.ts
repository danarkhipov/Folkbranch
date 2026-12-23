// Long drawing on the page gives the page a frame every few milliseconds, so the progress keeps moving and a tap is heard.
import { ExportCancelled } from './progress'

/**
 * Waits for what was just drawn on the page to be shown. A hidden tab shows nothing and holds timers back: there only the
 * next task is waited for, so an export goes on at full speed in a background tab.
 */
export const painted = (): Promise<void> => new Promise((resolve) => {
  if (typeof document === 'undefined' || document.hidden) {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => { channel.port1.close(); resolve() }
    channel.port2.postMessage(null)
    return
  }
  const done = () => { clearTimeout(timer); resolve() }
  const timer = setTimeout(done, 100)
  requestAnimationFrame(() => setTimeout(done))
})

/**
 * Awaited between small pieces of work: after `budget` ms it waits for the next frame to be shown, and throws once the run
 * is cancelled. A frame, not just the next task: tasks queued one after another (and scheduler.yield() more so) can go
 * ahead of drawing, and the count then stands still for a tenth of a second at a time. Several loops sharing one pacer
 * wait for the same frame.
 */
export function pacer(signal?: AbortSignal, budget = 10) {
  let since = performance.now()
  let waiting: Promise<void> | null = null
  const stop = () => { if (signal?.aborted) throw new ExportCancelled() }
  return async () => {
    stop()
    if (!waiting && performance.now() - since < budget) return
    waiting ??= painted().then(() => { since = performance.now(); waiting = null })
    await waiting
    stop()
  }
}
