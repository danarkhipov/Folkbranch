import { afterEach, describe, expect, it, vi } from 'vitest'
import { activateApiTransport } from '../lib/api-transport'
import { activateDemoMedia, resolveDemoFileUrl } from '../lib/browser-demo/media-url'
import type { BrowserDemoClient } from '../lib/browser-demo/client'
import { mediaUrl } from '../lib/client'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('browser demo page images', () => {
  it('resolves stored media IDs through the worker and refuses outside URLs', async () => {
    const request = vi.fn().mockResolvedValue(new Uint8Array([1, 2]))
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const release = activateDemoMedia({ request } as unknown as BrowserDemoClient)
    const releaseTransport = activateApiTransport(async () => {})
    try {
      expect(await resolveDemoFileUrl('/api/v1/media/photo-1/file?size=medium')).toBe('blob:local')
      expect(await resolveDemoFileUrl('/api/v1/media/photo-1/file?size=medium')).toBe('blob:local')
      expect(mediaUrl('photo-1', 'medium')).toBe('blob:local')
      expect(await resolveDemoFileUrl('https://example.com/tracker.png')).toBe('')
      expect(request).toHaveBeenCalledTimes(1)
      expect(request).toHaveBeenCalledWith({ type: 'media.read', filename: 'photo-1.medium.webp' })
    } finally {
      releaseTransport()
      release()
    }
    expect(revoke).toHaveBeenCalledWith('blob:local')
  })

  it('returns a local placeholder for uncached preview media without an HTTP fallback', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const release = activateApiTransport(async () => {})
    try {
      for (const size of ['thumb', 'medium', 'orig'] as const) {
        const url = mediaUrl('not-cached', size)
        expect(url).toMatch(/^data:image\//)
        expect(url).not.toContain('/api/')
      }
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      release()
    }
  })

  it('keeps the ordinary media endpoint when preview transport is inactive', () => {
    expect(mediaUrl('photo-1', 'thumb')).toBe('/api/v1/media/photo-1/file?size=thumb')
  })
})
