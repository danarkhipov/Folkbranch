import { afterEach, describe, expect, it, vi } from 'vitest'
import { activateDemoMedia, resolveDemoFileUrl } from '../lib/browser-demo/media-url'
import type { BrowserDemoClient } from '../lib/browser-demo/client'

afterEach(() => vi.restoreAllMocks())

describe('browser demo page images', () => {
  it('resolves stored media IDs through the worker and refuses outside URLs', async () => {
    const request = vi.fn().mockResolvedValue(new Uint8Array([1, 2]))
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const release = activateDemoMedia({ request } as unknown as BrowserDemoClient)
    try {
      expect(await resolveDemoFileUrl('/api/v1/media/photo-1/file?size=medium')).toBe('blob:local')
      expect(await resolveDemoFileUrl('/api/v1/media/photo-1/file?size=medium')).toBe('blob:local')
      expect(await resolveDemoFileUrl('https://example.com/tracker.png')).toBe('')
      expect(request).toHaveBeenCalledTimes(1)
      expect(request).toHaveBeenCalledWith({ type: 'media.read', filename: 'photo-1.medium.webp' })
    } finally {
      release()
    }
    expect(revoke).toHaveBeenCalledWith('blob:local')
  })
})
