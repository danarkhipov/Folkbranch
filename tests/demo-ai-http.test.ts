import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEMO_AI_LEDGER_APPLICATION_ID,
  DEMO_AI_LEDGER_SCHEMA_SQL,
  DEMO_AI_LEDGER_SCHEMA_VERSION,
} from '../demo/ai-gateway'
import { DEMO_AI_HTTP_BODY_LIMIT, DEMO_AI_HTTP_CHUNK_LIMIT, handleDemoAiRequest } from '../demo/ai-http'

const input = { text: 'Find a useful next step.', consent: true, visitorGrant: 'valid-test-grant' }

describe('unmounted demo AI HTTP adapter', () => {
  let dir: string
  let ledger: string
  let previousDataDir: string | undefined
  let previousVolumePath: string | undefined

  function initializeLedger(remaining: number) {
    const db = new Database(ledger)
    db.pragma(`application_id = ${DEMO_AI_LEDGER_APPLICATION_ID}`)
    db.pragma(`user_version = ${DEMO_AI_LEDGER_SCHEMA_VERSION}`)
    db.exec(DEMO_AI_LEDGER_SCHEMA_SQL)
    db.prepare("INSERT INTO demo_ai_budget (id, remaining) VALUES ('public-demo', ?)").run(remaining)
    db.close()
  }

  function remaining() {
    const db = new Database(ledger, { readonly: true, fileMustExist: true })
    try { return db.prepare("SELECT remaining FROM demo_ai_budget WHERE id = 'public-demo'").pluck().get() as number }
    finally { db.close() }
  }

  function request(body: unknown = input, overrides: { method?: string; headers?: Record<string, string>; signal?: AbortSignal } = {}) {
    const headers = new Headers({ 'content-type': 'application/json', ...overrides.headers })
    const method = overrides.method ?? 'POST'
    return new Request('http://localhost/unused-ai-adapter', {
      method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body), signal: overrides.signal,
    })
  }

  function options(overrides: Record<string, unknown> = {}) {
    return {
      enabled: true,
      budgetDbPath: ledger,
      verifyVisitorGrant: vi.fn((grant: string) => grant === 'valid-test-grant'),
      model: { complete: vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' })) },
      ...overrides,
    }
  }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folkbranch-demo-ai-http-'))
    ledger = path.join(dir, 'ai-budget.sqlite')
    previousDataDir = process.env.DATA_DIR
    previousVolumePath = process.env.RAILWAY_VOLUME_MOUNT_PATH
    process.env.DATA_DIR = dir
    delete process.env.RAILWAY_VOLUME_MOUNT_PATH
  })

  afterEach(() => {
    if (previousDataDir === undefined) delete process.env.DATA_DIR
    else process.env.DATA_DIR = previousDataDir
    if (previousVolumePath === undefined) delete process.env.RAILWAY_VOLUME_MOUNT_PATH
    else process.env.RAILWAY_VOLUME_MOUNT_PATH = previousVolumePath
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('is default-off before reading input and returns no CORS headers', async () => {
    initializeLedger(2)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const res = await handleDemoAiRequest(request(), options({ enabled: false, verifyVisitorGrant: verifier, model: { complete } }))
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('rejects wrong methods and content types with stable errors before authorization or debit', async () => {
    initializeLedger(3)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ verifyVisitorGrant: verifier, model: { complete } })
    const get = await handleDemoAiRequest(request(input, { method: 'GET' }), deps)
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST')
    expect(await get.json()).toEqual({ error: 'method_not_allowed' })
    const form = await handleDemoAiRequest(request(input, { headers: { 'content-type': 'application/x-www-form-urlencoded' } }), deps)
    expect(form.status).toBe(415)
    expect(await form.json()).toEqual({ error: 'unsupported_media_type' })
    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(3)
  })

  it('rejects malformed JSON without leaking parser details or touching the gateway', async () => {
    initializeLedger(2)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const req = new Request('http://localhost/unused-ai-adapter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' })
    const res = await handleDemoAiRequest(req, options({ verifyVisitorGrant: verifier, model: { complete } }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_request' })
    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('rejects framing conflicts, unsupported encodings, and false or malformed lengths before grant or debit', async () => {
    initializeLedger(3)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ verifyVisitorGrant: verifier, model: { complete } })
    const body = JSON.stringify(input)
    const bytes = new TextEncoder().encode(body)
    const makeRequest = (headers: Record<string, string>) => {
      const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close() } }, { highWaterMark: 0 })
      return new Request('http://localhost/unused-ai-adapter', {
        method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: stream, duplex: 'half',
      } as RequestInit & { duplex: 'half' })
    }
    const invalidHeaders: { name: string; headers: Record<string, string>; status: number }[] = [
      { name: 'zero content length', headers: { 'content-length': '0' }, status: 400 },
      { name: 'short content length', headers: { 'content-length': '1' }, status: 400 },
      { name: 'long content length', headers: { 'content-length': String(bytes.byteLength + 1) }, status: 400 },
      { name: 'content length plus transfer encoding', headers: { 'content-length': String(bytes.byteLength), 'transfer-encoding': 'chunked' }, status: 400 },
      { name: 'unsupported gzip encoding', headers: { 'content-encoding': 'gzip' }, status: 415 },
      { name: 'malformed content length', headers: { 'content-length': '1x' }, status: 400 },
      { name: 'conflicting content lengths', headers: { 'content-length': '1, 2' }, status: 400 },
    ]
    for (const invalid of invalidHeaders) {
      const res = await handleDemoAiRequest(makeRequest(invalid.headers), deps)
      expect(res.status, invalid.name).toBe(invalid.status)
      expect(await res.json(), invalid.name).toEqual({ error: invalid.status === 415 ? 'unsupported_media_type' : 'invalid_request' })
      expect(remaining(), invalid.name).toBe(3)
      expect(verifier, invalid.name).not.toHaveBeenCalled()
      expect(complete, invalid.name).not.toHaveBeenCalled()
    }
  })

  it('rejects declared and streamed oversized bodies before grant, debit, or model calls', async () => {
    initializeLedger(2)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ verifyVisitorGrant: verifier, model: { complete } })
    let declaredPulls = 0
    let declaredCancelled = false
    const declaredBody = new ReadableStream<Uint8Array>({ pull() { declaredPulls++ }, cancel() { declaredCancelled = true } }, { highWaterMark: 0 })
    const declared = new Request('http://localhost/unused-ai-adapter', {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(DEMO_AI_HTTP_BODY_LIMIT + 1) }, body: declaredBody, duplex: 'half',
    } as RequestInit & { duplex: 'half' })
    const declaredResponse = await handleDemoAiRequest(declared, deps)
    expect(declaredResponse.status).toBe(413)
    expect(await declaredResponse.json()).toEqual({ error: 'payload_too_large' })
    expect(declaredPulls).toBe(0)
    expect(declaredCancelled).toBe(true)

    for (const contentLength of [undefined, '1']) {
      let chunks = 0
      let cancelled = false
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          chunks++
          controller.enqueue(chunks === 1 ? new Uint8Array(DEMO_AI_HTTP_BODY_LIMIT) : new Uint8Array([0x7b]))
        },
        cancel() { cancelled = true },
      }, { highWaterMark: 0 })
      const headers = new Headers({ 'content-type': 'application/json' })
      if (contentLength !== undefined) headers.set('content-length', contentLength)
      const streamed = new Request('http://localhost/unused-ai-adapter', { method: 'POST', headers, body: stream, duplex: 'half' } as RequestInit & { duplex: 'half' })
      const res = await handleDemoAiRequest(streamed, deps)
      expect(res.status).toBe(413)
      expect(await res.json()).toEqual({ error: 'payload_too_large' })
      expect(cancelled).toBe(true)
      expect(chunks).toBeLessThanOrEqual(2)
    }

    let emptyChunks = 0
    let emptyCancelled = false
    const emptyStream = new ReadableStream<Uint8Array>({
      pull(controller) { emptyChunks++; controller.enqueue(new Uint8Array()) },
      cancel() { emptyCancelled = true },
    }, { highWaterMark: 0 })
    const emptyRequest = new Request('http://localhost/unused-ai-adapter', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: emptyStream, duplex: 'half',
    } as RequestInit & { duplex: 'half' })
    const emptyResponse = await handleDemoAiRequest(emptyRequest, deps)
    expect(emptyResponse.status).toBe(413)
    expect(await emptyResponse.json()).toEqual({ error: 'payload_too_large' })
    expect(emptyChunks).toBeLessThanOrEqual(DEMO_AI_HTTP_CHUNK_LIMIT + 1)
    expect(emptyCancelled).toBe(true)

    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('cancels a pending body read on request abort or its bounded timeout before gateway work', async () => {
    initializeLedger(2)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ verifyVisitorGrant: verifier, model: { complete } })

    const makeHangingRequest = (signal?: AbortSignal, hangOnCancel = false) => {
      let markStarted!: () => void
      let markCancelled!: () => void
      const started = new Promise<void>((resolve) => { markStarted = resolve })
      const cancelled = new Promise<void>((resolve) => { markCancelled = resolve })
      const stream = new ReadableStream<Uint8Array>({
        pull() { markStarted() },
        cancel() { markCancelled(); if (hangOnCancel) return new Promise<void>(() => {}); return undefined },
      }, { highWaterMark: 0 })
      return {
        started,
        cancelled,
        request: new Request('http://localhost/unused-ai-adapter', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, signal, duplex: 'half',
        } as RequestInit & { duplex: 'half' }),
      }
    }

    const controller = new AbortController()
    const abortedBody = makeHangingRequest(controller.signal)
    const aborting = handleDemoAiRequest(abortedBody.request, deps)
    await abortedBody.started
    controller.abort(new Error('disconnect during upload'))
    const abortedResponse = await aborting
    expect(abortedResponse.status).toBe(408)
    expect(await abortedResponse.json()).toEqual({ error: 'request_cancelled' })
    await abortedBody.cancelled

    const slowBody = makeHangingRequest(undefined, true)
    const timedOut = handleDemoAiRequest(slowBody.request, { ...deps, bodyTimeoutMs: 15 })
    await slowBody.started
    const timeoutResponse = await timedOut
    expect(timeoutResponse.status).toBe(408)
    expect(await timeoutResponse.json()).toEqual({ error: 'request_timeout' })
    await slowBody.cancelled

    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('cancels a body that is already aborted before the adapter starts reading it', async () => {
    initializeLedger(2)
    const controller = new AbortController()
    let cancelled = false
    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull() { pulled++ },
      cancel() { cancelled = true },
    }, { highWaterMark: 0 })
    const req = {
      method: 'POST',
      headers: new Headers({ 'content-type': 'application/json' }),
      body: stream,
      signal: controller.signal,
    } as Request
    controller.abort(new Error('already disconnected'))
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const res = await handleDemoAiRequest(req, options({ verifyVisitorGrant: verifier, model: { complete } }))
    expect(res.status).toBe(408)
    expect(await res.json()).toEqual({ error: 'request_cancelled' })
    expect(cancelled).toBe(true)
    expect(pulled).toBe(0)
    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('requires an injected grant verifier even when a request includes Origin', async () => {
    initializeLedger(2)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const noVerifier = await handleDemoAiRequest(request(input, { headers: { origin: 'https://trusted.example' } }), options({ verifyVisitorGrant: undefined, model: { complete } }))
    expect(noVerifier.status).toBe(503)
    expect(await noVerifier.json()).toEqual({ error: 'unavailable' })
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)

    const res = await handleDemoAiRequest(request(input, { headers: { origin: 'https://trusted.example' } }), options({ verifyVisitorGrant: vi.fn(() => false), model: { complete } }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'grant_denied' })
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('fails closed on exhausted or unavailable budget without invoking the model', async () => {
    initializeLedger(0)
    const exhaustedModel = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const exhausted = await handleDemoAiRequest(request(), options({ model: { complete: exhaustedModel } }))
    expect(exhausted.status).toBe(429)
    expect(await exhausted.json()).toEqual({ error: 'budget_exhausted' })
    expect(exhaustedModel).not.toHaveBeenCalled()
    expect(remaining()).toBe(0)

    const missing = path.join(dir, 'missing.sqlite')
    const missingModel = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const unavailable = await handleDemoAiRequest(request(), options({ budgetDbPath: missing, model: { complete: missingModel } }))
    expect(unavailable.status).toBe(503)
    expect(await unavailable.json()).toEqual({ error: 'unavailable' })
    expect(fs.existsSync(missing)).toBe(false)
    expect(missingModel).not.toHaveBeenCalled()
    expect(remaining()).toBe(0)
  })

  it('parses valid JSON, passes a mock result through, and spends one ledger unit', async () => {
    initializeLedger(2)
    const complete = vi.fn(async (text: string) => ({ type: 'text', text: `Reply to: ${text}` }))
    const deps = options({ model: { complete } })
    const body = JSON.stringify(input)
    const res = await handleDemoAiRequest(request(input, { headers: { 'content-length': String(Buffer.byteLength(body)), 'content-encoding': 'identity' } }), deps)
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
    expect(await res.json()).toEqual({ type: 'text', text: 'Reply to: Find a useful next step.' })
    expect(complete).toHaveBeenCalledTimes(1)
    expect(remaining()).toBe(1)
  })

  it('propagates request abort to the model and does not refund the committed debit', async () => {
    initializeLedger(1)
    const controller = new AbortController()
    let modelSignal: AbortSignal | undefined
    const complete = vi.fn((_text: string, { signal }: { signal: AbortSignal }) => new Promise<never>((_resolve, reject) => {
      modelSignal = signal
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    const running = handleDemoAiRequest(request(input, { signal: controller.signal }), options({ model: { complete } }))
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1))
    controller.abort(new Error('disconnect'))
    const response = await running
    expect(response.status).toBe(408)
    expect(await response.json()).toEqual({ error: 'request_cancelled' })
    expect(modelSignal?.aborted).toBe(true)
    expect(remaining()).toBe(0)
  })

  it('does not send a success response if the request aborts as a completed model result returns', async () => {
    initializeLedger(1)
    const controller = new AbortController()
    const complete = vi.fn(() => {
      const result = Promise.resolve({ type: 'text', text: 'A bounded answer.' })
      result.then(() => queueMicrotask(() => controller.abort(new Error('disconnect after completion'))))
      return result
    })
    const res = await handleDemoAiRequest(request(input, { signal: controller.signal }), options({ model: { complete } }))
    expect(res.status).toBe(408)
    expect(await res.json()).toEqual({ error: 'request_cancelled' })
    expect(complete).toHaveBeenCalledTimes(1)
    expect(remaining()).toBe(0)
  })

  it('rejects non-byte chunks and copies slices instead of retaining oversized backing buffers', async () => {
    initializeLedger(3)
    const verifier = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ verifyVisitorGrant: verifier, model: { complete } })
    const nonBytes = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue({ byteLength: 1 } as unknown as Uint8Array); controller.close() },
    }, { highWaterMark: 0 })
    const invalid = new Request('http://localhost/unused-ai-adapter', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: nonBytes, duplex: 'half',
    } as RequestInit & { duplex: 'half' })
    const invalidResponse = await handleDemoAiRequest(invalid, deps)
    expect(invalidResponse.status).toBe(400)
    expect(await invalidResponse.json()).toEqual({ error: 'invalid_request' })
    expect(verifier).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(3)

    const body = JSON.stringify(input)
    const bytes = new TextEncoder().encode(body)
    const largeBacking = new Uint8Array(1024 * 1024)
    largeBacking.set(bytes)
    let pulls = 0
    const sliced = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls++
        if (pulls === 1) controller.enqueue(largeBacking.subarray(0, bytes.byteLength))
        else { largeBacking.fill(0, 0, bytes.byteLength); controller.close() }
      },
    }, { highWaterMark: 0 })
    const exact = new Request('http://localhost/unused-ai-adapter', {
      method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(bytes.byteLength) }, body: sliced, duplex: 'half',
    } as RequestInit & { duplex: 'half' })
    const copied = await handleDemoAiRequest(exact, deps)
    expect(copied.status).toBe(200)
    expect(await copied.json()).toEqual({ type: 'text', text: 'A bounded answer.' })
    expect(complete).toHaveBeenCalledTimes(1)
    expect(remaining()).toBe(2)
  })

  it('allows only one of two concurrent adapter requests to spend the last unit', async () => {
    initializeLedger(1)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ model: { complete } })
    const [first, second] = await Promise.all([
      handleDemoAiRequest(request(), deps),
      handleDemoAiRequest(request(), deps),
    ])
    expect([first.status, second.status].sort()).toEqual([200, 429])
    expect(complete).toHaveBeenCalledTimes(1)
    expect(remaining()).toBe(0)
  })
})
