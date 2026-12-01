// An unmounted HTTP boundary for the future demo AI gateway. It deliberately provides no CORS policy, origin-based
// authorization, provider, or route: callers must inject the existing trusted visitor-grant verifier. Raw request
// framing remains the trusted ingress's job; a bridge that converts an HTTP request to Request may normalize headers.
import { performance } from 'node:perf_hooks'
import { DemoAiGatewayError, runDemoAiGateway, type DemoAiGatewayOptions } from './ai-gateway'

export const DEMO_AI_HTTP_BODY_LIMIT = 8 * 1024
export const DEMO_AI_HTTP_CHUNK_LIMIT = 512
export const DEMO_AI_HTTP_OUTPUT_LIMIT = 12 * 1024
export const DEMO_AI_HTTP_BODY_TIMEOUT_MS = 10_000
const MAX_BODY_TIMEOUT_MS = 15_000

type HttpErrorCode = 'invalid_request' | 'payload_too_large' | 'cancelled' | 'timeout'

class HttpInputError extends Error {
  readonly code: HttpErrorCode
  constructor(code: HttpErrorCode) { super(code); this.code = code }
}

function jsonResponse(status: number, error: string) {
  return Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } })
}

function cancelRequestBody(request: Request) {
  try { void request.body?.cancel().catch(() => {}) } catch { /* a caller may already hold the stream lock */ }
}

function errorResponse(code: string, request: Request) {
  if (request.signal.aborted || code === 'cancelled') return jsonResponse(408, 'request_cancelled')
  if (code === 'timeout') return jsonResponse(408, 'request_timeout')
  switch (code) {
    case 'invalid_request': return jsonResponse(400, 'invalid_request')
    case 'payload_too_large': return jsonResponse(413, 'payload_too_large')
    case 'disabled': return jsonResponse(404, 'not_found')
    case 'grant_denied': return jsonResponse(403, 'grant_denied')
    case 'budget_exhausted': return jsonResponse(429, 'budget_exhausted')
    case 'budget_unavailable':
    case 'misconfigured': return jsonResponse(503, 'unavailable')
    case 'model_failed':
    case 'invalid_model_output': return jsonResponse(502, 'model_unavailable')
    default: return jsonResponse(500, 'internal_error')
  }
}

async function readBoundedJson(request: Request, timeoutMs: number): Promise<unknown> {
  const declared = request.headers.get('content-length')
  let declaredLength: bigint | undefined
  if (declared !== null) {
    if (!/^\d+$/.test(declared)) {
      cancelRequestBody(request)
      throw new HttpInputError('invalid_request')
    }
    declaredLength = BigInt(declared)
    if (declaredLength > BigInt(DEMO_AI_HTTP_BODY_LIMIT)) {
      cancelRequestBody(request)
      throw new HttpInputError('payload_too_large')
    }
  }

  const reader = request.body?.getReader()
  if (!reader) throw new HttpInputError('invalid_request')
  const deadline = performance.now() + timeoutMs
  const readNext = () => new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
    let settled = false
    const finish = (error: unknown, result?: ReadableStreamReadResult<Uint8Array>) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      request.signal.removeEventListener('abort', onAbort)
      if (error !== null) reject(error)
      else resolve(result!)
    }
    const cancel = (error: HttpInputError) => {
      finish(error)
      // Do not await the stream's cancellation algorithm; an untrusted body source may never settle it.
      void reader.cancel().catch(() => {})
    }
    const onAbort = () => cancel(new HttpInputError('cancelled'))
    const remainingMs = deadline - performance.now()
    const timer = setTimeout(() => cancel(new HttpInputError('timeout')), Math.max(0, remainingMs))
    request.signal.addEventListener('abort', onAbort, { once: true })
    if (request.signal.aborted) {
      onAbort()
      return
    }
    if (remainingMs <= 0) {
      cancel(new HttpInputError('timeout'))
      return
    }
    reader.read().then((result) => finish(null, result), (error) => {
      finish(request.signal.aborted ? new HttpInputError('cancelled') : error)
    })
  })

  const chunks: Uint8Array[] = []
  let size = 0
  let chunkCount = 0
  try {
    while (true) {
      if (performance.now() >= deadline) {
        void reader.cancel().catch(() => {})
        throw new HttpInputError('timeout')
      }
      const { value, done } = await readNext()
      if (performance.now() >= deadline) {
        void reader.cancel().catch(() => {})
        throw new HttpInputError('timeout')
      }
      if (done) break
      chunkCount++
      if (chunkCount > DEMO_AI_HTTP_CHUNK_LIMIT) {
        void reader.cancel().catch(() => {})
        throw new HttpInputError('payload_too_large')
      }
      if (!(value instanceof Uint8Array)) {
        void reader.cancel().catch(() => {})
        throw new HttpInputError('invalid_request')
      }
      size += value.byteLength
      if (size > DEMO_AI_HTTP_BODY_LIMIT) {
        void reader.cancel().catch(() => {})
        throw new HttpInputError('payload_too_large')
      }
      const ownedChunk = new Uint8Array(value.byteLength)
      ownedChunk.set(value)
      chunks.push(ownedChunk)
    }
  } catch (error) {
    if (error instanceof HttpInputError) throw error
    if (request.signal.aborted) throw new HttpInputError('cancelled')
    throw new HttpInputError('invalid_request')
  } finally {
    try { reader.releaseLock() } catch { /* the stream may already have been cancelled */ }
  }

  if (declaredLength !== undefined && BigInt(size) !== declaredLength) throw new HttpInputError('invalid_request')
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
  } catch {
    throw new HttpInputError('invalid_request')
  }
}

/**
 * Parses a bounded JSON request and delegates to the pre-provisioned gateway. This module is intentionally not
 * mounted by any app route; enabling it requires an explicit trusted verifier, a dedicated ledger, and local wiring.
 */
export interface DemoAiHttpOptions extends Omit<DemoAiGatewayOptions, 'signal'> {
  /** Shorter bounds are useful to callers/tests; the production default and maximum are both finite. */
  bodyTimeoutMs?: number
}

export async function handleDemoAiRequest(request: Request, options: DemoAiHttpOptions = {}): Promise<Response> {
  if (options.enabled !== true) {
    cancelRequestBody(request)
    return jsonResponse(404, 'not_found')
  }
  if (request.signal.aborted) {
    cancelRequestBody(request)
    return errorResponse('cancelled', request)
  }
  if (request.method !== 'POST') {
    cancelRequestBody(request)
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { allow: 'POST', 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' },
    })
  }
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    cancelRequestBody(request)
    return jsonResponse(415, 'unsupported_media_type')
  }
  if (request.headers.has('content-length') && request.headers.has('transfer-encoding')) {
    cancelRequestBody(request)
    return jsonResponse(400, 'invalid_request')
  }
  const contentEncoding = request.headers.get('content-encoding')
  if (contentEncoding !== null && contentEncoding.trim().toLowerCase() !== 'identity') {
    cancelRequestBody(request)
    return jsonResponse(415, 'unsupported_media_type')
  }

  try {
    const bodyTimeoutMs = Number.isSafeInteger(options.bodyTimeoutMs) && options.bodyTimeoutMs! > 0
      ? Math.min(options.bodyTimeoutMs!, MAX_BODY_TIMEOUT_MS)
      : DEMO_AI_HTTP_BODY_TIMEOUT_MS
    const input = await readBoundedJson(request, bodyTimeoutMs)
    const answer = await runDemoAiGateway(input, { ...options, signal: request.signal })
    if (request.signal.aborted) return errorResponse('cancelled', request)
    const serialized = JSON.stringify(answer)
    if (new TextEncoder().encode(serialized).byteLength > DEMO_AI_HTTP_OUTPUT_LIMIT) return jsonResponse(502, 'model_unavailable')
    return new Response(serialized, { status: 200, headers: { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' } })
  } catch (error) {
    if (error instanceof HttpInputError) return errorResponse(error.code, request)
    if (error instanceof DemoAiGatewayError) return errorResponse(error.code, request)
    return errorResponse('internal_error', request)
  }
}
