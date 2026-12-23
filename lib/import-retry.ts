// A lazy file that did not come is a bad line until proven otherwise: asked for again after a short pause, and only when it
// still fails is the server asked whether this page's build is gone (lib/sync/version.ts).
import { checkNewBuild, isStaleChunk } from './sync/version'

export const RETRY_WAITS = [400, 1200]

/** `import()` with a couple of spaced retries. Offline it fails at once: waiting would only delay saying so. */
export async function importRetry<T>(load: () => Promise<T>, waits: number[] = RETRY_WAITS): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await load() } catch (e) {
      if (i >= waits.length || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        if (isStaleChunk(e)) void checkNewBuild()
        throw e
      }
      await new Promise((r) => setTimeout(r, waits[i]))
    }
  }
}
