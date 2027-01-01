import { afterEach, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { copyFrame, originalPhoto } from '../lib/photos/copy'

afterEach(() => vi.unstubAllGlobals())

it('places all four corners inside the rotated image before taking an off-centre crop', () => {
  // With no change to scale, the original top left must visit each corner in turn.
  const offsets = [[0, 0], [300, 0], [400, 300], [0, 400]]
  for (const [turns, [x, y]] of offsets.entries()) {
    const frame = copyFrame(400, 300, turns, { x: 25, y: 5, width: 160, height: 100 })
    expect(frame).toEqual({ x: x - 25, y: y - 5, width: 160, height: 100 })
  }
  expect(copyFrame(400, 300, 1, { x: 6, y: 10, width: 295, height: 391 })).toEqual({ x: 294, y: -10, width: 294, height: 390 })
})

it('uses the original when it fits, but skips decoding oversized or unsupported originals', async () => {
  const data = await sharp({ create: { width: 64, height: 40, channels: 3, background: 'blue' } }).png().toBuffer()
  const huge = Buffer.from(data)
  huge.writeUInt32BE(5000, 16)
  huge.writeUInt32BE(5000, 20)
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(data))
    .mockResolvedValueOnce(new Response(huge))
    .mockResolvedValueOnce(new Response('unsupported'))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', fetch)
  const read = () => originalPhoto('/photo', new AbortController().signal)
  const file = await read()
  expect(file).toBeInstanceOf(Blob)
  expect(Buffer.from(await file!.arrayBuffer())).toEqual(data)
  await expect(read()).resolves.toBeNull()
  await expect(read()).resolves.toBeNull()
  await expect(read()).rejects.toThrow('Original unavailable')
})
