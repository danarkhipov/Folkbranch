import { demoAiResponseSchema, type DemoAiResponse } from './ai-response'

const PATH = '/api/preview-ai/turn'
const MAX_RESPONSE = 12 * 1024
const MAX_CHUNKS = 512
const TIMEOUT_MS = 35_000

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => { cleanup(); reject(signal.reason ?? new DOMException('Aborted', 'AbortError')) }
    const cleanup = () => signal.removeEventListener('abort', onAbort)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(value => { cleanup(); resolve(value) }, error => { cleanup(); reject(error) })
    if (signal.aborted) onAbort()
  })
}

/** The grant comes from the configured gateway, never from the archive or a provider key. */
export function createPreviewGatewayClient(options: {
  getVisitorGrant: (signal: AbortSignal) => Promise<string>
  fetcher?: typeof fetch
  origin?: string
  timeoutMs?: number
}) {
  const origin = options.origin ?? location.origin
  const url = new URL(PATH, origin)
  if (url.origin !== origin || !['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid preview gateway origin')
  const fetcher = options.fetcher ?? fetch
  return async (text: string, consent: true, parent?: AbortSignal): Promise<DemoAiResponse> => {
    if (consent !== true || !text.trim() || text.length > 2_000) throw new Error('Invalid preview assistant request')
    const controller = new AbortController()
    const onAbort = () => controller.abort(parent?.reason)
    const timeout = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs! > 0 ? Math.min(options.timeoutMs!, TIMEOUT_MS) : TIMEOUT_MS
    const timer = setTimeout(() => controller.abort(), timeout)
    parent?.addEventListener('abort', onAbort, { once: true })
    if (parent?.aborted) onAbort()
    try {
      controller.signal.throwIfAborted()
      const visitorGrant = await abortable(Promise.resolve().then(() => {
        controller.signal.throwIfAborted()
        return options.getVisitorGrant(controller.signal)
      }), controller.signal)
      controller.signal.throwIfAborted()
      if (typeof visitorGrant !== 'string' || !visitorGrant.length || visitorGrant.length > 512) throw new Error('Preview assistant is unavailable')
      const response = await abortable(fetcher(url.href, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), consent: true, visitorGrant }),
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal,
      }), controller.signal)
      if (!response.ok || response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json' || !response.body) {
        void response.body?.cancel().catch(() => {})
        throw new Error('Preview assistant is unavailable')
      }
      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let size = 0, count = 0
      try {
        for (;;) {
          controller.signal.throwIfAborted()
          const { value, done } = await abortable(reader.read(), controller.signal)
          controller.signal.throwIfAborted()
          if (done) break
          if (!(value instanceof Uint8Array) || ++count > MAX_CHUNKS || (size += value.byteLength) > MAX_RESPONSE) throw new Error('Invalid preview assistant response')
          chunks.push(new Uint8Array(value))
        }
      } catch (error) {
        void reader.cancel().catch(() => {})
        throw error
      } finally { try { reader.releaseLock() } catch { /* A stalled stream may still hold a pending read. */ } }
      const bytes = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
      return demoAiResponseSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
    } finally {
      clearTimeout(timer)
      parent?.removeEventListener('abort', onAbort)
    }
  }
}
