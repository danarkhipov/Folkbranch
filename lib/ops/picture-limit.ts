// How large a picture this server decodes. A file of half a megabyte can hold hundreds of millions of points, and what it
// costs depends on the format: a plain JPEG, PNG or TIFF is read line by line, the others are laid out in memory whole.
import sharp, { type Metadata } from 'sharp'

const RASTER = ['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff', 'avif']
/** Read line by line: a poster scan of 200 megapixels takes under 150 MB. */
const BY_LINES = 268_000_000
/** Laid out whole: 50 megapixels take about 250 MB, and small servers have 512 in all. */
const WHOLE = 50_000_000
/** AVIF and HEIC take some twenty bytes a point. */
const MODERN = 16_000_000

export function maxPixels(m: Pick<Metadata, 'format' | 'isProgressive'>) {
  if (m.format === 'heif') return MODERN
  return !m.isProgressive && ['jpeg', 'png', 'tiff'].includes(m.format ?? '') ? BY_LINES : WHOLE
}

/** What a picture says about itself, from its first bytes. `fits`: small enough to decode here. Null when it is not a raster picture. */
export async function readPicture(buf: Buffer): Promise<{ format: string; fits: boolean } | null> {
  const m = await sharp(buf, { failOn: 'none' }).metadata().catch(() => null)
  if (!m?.format || !RASTER.includes(m.format)) return null
  return { format: m.format, fits: !!m.width && !!m.height && m.width * m.height <= maxPixels(m) }
}
