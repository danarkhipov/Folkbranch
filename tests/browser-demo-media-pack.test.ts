import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSeedMedia, readSeedMediaBatch, saveSeedMedia } from '../lib/browser-demo/media-pack'

afterEach(() => vi.unstubAllGlobals())

describe('browser demo media pack', () => {
  it('keeps the seed image on local storage and reads only the requested file', async () => {
    let stored = new Blob()
    const handle = {
      createWritable: async () => ({
        write: async (bytes: ArrayBuffer) => { stored = new Blob([bytes]) },
        close: async () => {}, abort: async () => {},
      }),
      getFile: vi.fn(async () => stored),
    }
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({ getFileHandle: async () => handle }) } })
    const header = new TextEncoder().encode(JSON.stringify({ 'a.webp': { offset: 0, size: 2 }, 'b.webp': { offset: 2, size: 3 } }))
    const bytes = new Uint8Array(4 + header.length + 5)
    new DataView(bytes.buffer).setUint32(0, header.length)
    bytes.set(header, 4)
    bytes.set([1, 2, 3, 4, 5], 4 + header.length)
    await saveSeedMedia(bytes.buffer)
    expect([...await readSeedMedia('b.webp')]).toEqual([3, 4, 5])
    handle.getFile.mockClear()
    const batch = await readSeedMediaBatch(['a.webp', 'missing.webp', 'b.webp'])
    expect(handle.getFile).toHaveBeenCalledTimes(1)
    expect(batch.map(({ name, bytes }) => [name, [...bytes]])).toEqual([['a.webp', [1, 2]], ['b.webp', [3, 4, 5]]])
    await expect(readSeedMedia('missing.webp')).rejects.toThrow('not found')
  })
})
