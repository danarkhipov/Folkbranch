// A small file can hold hundreds of millions of points: it is kept, but never laid out in the server's memory.
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { saveAttachment } from '../lib/agent/attachments'
import { getDb, schema } from '../lib/db'
import { getMedia, readMediaFile, storeUpload, uploadMedia } from '../lib/ops/media'
import { maxPixels, readPicture } from '../lib/ops/picture-limit'
import { mediaFile } from '../lib/storage'
import fs from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import { owner, reader } from './fixture-family'

const flat = (side: number) => sharp({ create: { width: side, height: side, channels: 3, background: '#a83' }, limitInputPixels: false })

describe('pictures too large to decode', () => {
  it('the limit depends on how the format is read', () => {
    const at = (format: 'jpeg' | 'png' | 'webp' | 'heif', isProgressive = false) => maxPixels({ format, isProgressive })
    expect(at('jpeg')).toBeGreaterThan(200_000_000)
    expect(at('jpeg', true)).toBe(50_000_000)
    expect(at('png', true)).toBe(50_000_000)
    expect(at('webp')).toBe(50_000_000)
    expect(at('heif')).toBeLessThan(at('webp'))
  })
  it('a picture that would take hundreds of megabytes is kept as a file, in the archive and in the chat', async () => {
    const big = await flat(7200).png({ progressive: true, compressionLevel: 9 }).toBuffer()
    expect(big.length).toBeLessThan(1_000_000)
    expect(await readPicture(big)).toEqual({ format: 'png', fits: false })
    expect((await storeUpload(big, 'карта.png', 'u')).kind).toBe('file')
    expect((await saveAttachment(owner, big, 'карта.png')).kind).toBe('binary')
  }, 60_000)
  it('a large scan read line by line still becomes a photo', async () => {
    const scan = await flat(7200).jpeg().toBuffer()
    expect(await readPicture(scan)).toEqual({ format: 'jpeg', fits: true })
    expect((await storeUpload(scan, 'скан.jpg', 'u')).kind).toBe('image')
  }, 60_000)
  it('a reader opening one an older version kept as a photo gets its middle copy', async () => {
    const { id } = await uploadMedia(owner, await flat(400).jpeg().toBuffer(), 'старое.jpg')
    const file = getDb().select().from(schema.media).where(eq(schema.media.id, id)).get()!.filename
    await fs.writeFile(mediaFile(file), await flat(7200).webp({ lossless: true }).toBuffer())
    expect(getMedia(owner, id).kind).toBe('image')
    const meta = await sharp((await readMediaFile(reader, id, 'orig')).data).metadata()
    expect([meta.format, meta.width]).toEqual(['jpeg', 400])
  }, 60_000)
})
