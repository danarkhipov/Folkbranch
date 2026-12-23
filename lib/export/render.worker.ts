// Draws an exported chart off the page, so the page keeps answering while a large family is drawn. Cancelling ends the worker.
import { runRender, type RenderJob } from './render-jobs'
import type { FromRender } from './render'

const post = (message: FromRender) => (self as unknown as { postMessage: (m: FromRender) => void }).postMessage(message)

self.onmessage = async (event: MessageEvent<RenderJob>) => {
  // Dedicated workers normally receive an empty origin from their parent.
  if (event.origin !== '' && event.origin !== self.location.origin) return
  // Not every report is worth a message: the page shows a count, not every card.
  let last = 0
  try {
    const result = await runRender(event.data, (phase, done, total) => {
      const now = performance.now()
      if (phase === 'draw' && done !== total && now - last < 80) return
      last = now
      post({ type: 'phase', phase, done, total })
    }, undefined, () => new OffscreenCanvas(1, 1))
    post({ type: 'done', result })
  } catch (error) {
    post({ type: 'error', message: (error as Error).message })
  }
}

/** Whether this browser can draw a picture here: a canvas with no page, and fonts of the worker's own. */
const canDraw = () => {
  try { return typeof FontFace !== 'undefined' && 'fonts' in self && !!new OffscreenCanvas(1, 1).getContext('2d') } catch { return false }
}
post({ type: 'ready', picture: canDraw() })
