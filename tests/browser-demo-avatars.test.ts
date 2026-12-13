import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoAvatar, prepareDemoAvatars } from '../lib/browser-demo/avatars'
import type { BrowserDemoClient } from '../lib/browser-demo/client'
import type { Graph } from '../lib/types'

afterEach(() => vi.restoreAllMocks())

describe('browser demo portraits', () => {
  it('uses local image URLs and releases them after the demo closes', async () => {
    const request = vi.fn().mockResolvedValue([{ name: 'portrait.thumb.webp', bytes: new Uint8Array([1, 2]) }])
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:demo')
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const graph = { persons: [{ avatarMediaId: 'portrait' }, { avatarMediaId: 'portrait' }] } as Graph
    const release = await prepareDemoAvatars({ request } as unknown as BrowserDemoClient, graph)
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith({ type: 'media.readMany', filenames: ['portrait.thumb.webp'] })
    expect(demoAvatar('portrait')).toBe('blob:demo')
    expect(demoAvatar('missing')).toBeUndefined()
    release()
    expect(demoAvatar('portrait')).toBeNull()
    expect(create).toHaveBeenCalledTimes(1)
    expect(revoke).toHaveBeenCalledWith('blob:demo')
  })

  it('allows the graph to open when a seed portrait is missing', async () => {
    const request = vi.fn().mockRejectedValue(Object.assign(new Error('not found'), { status: 404 }))
    const graph = { persons: [{ avatarMediaId: 'missing' }] } as Graph
    const release = await prepareDemoAvatars({ request } as unknown as BrowserDemoClient, graph)
    expect(demoAvatar('missing')).toBeUndefined()
    release()
  })
})
