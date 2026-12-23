import { describe, expect, it, vi } from 'vitest'
import { createPreviewGatewayClient } from '../lib/browser-demo/ai-gateway-client'

const origin = 'https://preview.example'
const ok = () => Response.json({ type: 'text', text: 'Hello' })

describe('browser preview gateway client', () => {
  it('sends only the agreed text and grant to the same origin without credentials', async () => {
    const fetcher = vi.fn(async () => ok())
    const ask = createPreviewGatewayClient({ origin, getVisitorGrant: async () => 'grant', fetcher: fetcher as typeof fetch })
    expect(await ask('  hello  ', true)).toEqual({ type: 'text', text: 'Hello' })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${origin}/api/preview-ai/turn`)
    expect(JSON.parse(init.body as string)).toEqual({ text: 'hello', consent: true, visitorGrant: 'grant' })
    expect(init).toMatchObject({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  })

  it('rejects invalid requests and origins before contacting the gateway', async () => {
    const fetcher = vi.fn(async () => ok())
    const ask = createPreviewGatewayClient({ origin, getVisitorGrant: async () => 'grant', fetcher: fetcher as typeof fetch })
    await expect(ask('hello', false as true)).rejects.toThrow()
    await expect(ask(' ', true)).rejects.toThrow()
    await expect(ask('x'.repeat(2001), true)).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
    expect(() => createPreviewGatewayClient({ origin: 'https://preview.example/other', getVisitorGrant: async () => 'grant' })).toThrow()
  })

  it('rejects malformed and oversized responses', async () => {
    for (const response of [Response.json({ type: 'unexpected' }), new Response('x'.repeat(13000), { headers: { 'content-type': 'application/json' } }), new Response('bad', { headers: { 'content-type': 'text/plain' } })]) {
      const ask = createPreviewGatewayClient({ origin, getVisitorGrant: async () => 'grant', fetcher: async () => response })
      await expect(ask('hello', true)).rejects.toThrow()
    }
  })

  it('times out even if the grant provider or response stream ignores cancellation', async () => {
    const never = new Promise<never>(() => {})
    const grant = createPreviewGatewayClient({ origin, timeoutMs: 20, getVisitorGrant: () => never })
    await expect(grant('hello', true)).rejects.toThrow()
    const stream = new ReadableStream<Uint8Array>({ pull: () => never, cancel: () => never })
    const ask = createPreviewGatewayClient({ origin, timeoutMs: 20, getVisitorGrant: async () => 'grant', fetcher: async () => new Response(stream, { headers: { 'content-type': 'application/json' } }) })
    await expect(ask('hello', true)).rejects.toThrow()
  })

  it('honors a caller cancellation while a request is pending', async () => {
    const controller = new AbortController()
    const ask = createPreviewGatewayClient({ origin, getVisitorGrant: async () => 'grant', fetcher: () => new Promise(() => {}) })
    const pending = ask('hello', true, controller.signal)
    controller.abort()
    await expect(pending).rejects.toThrow()
  })
})
