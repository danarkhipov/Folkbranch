import { OpError } from '../op-error'

export const DEMO_PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const DEMO_PHOTO_MAX_PIXELS = 16_000_000
export const DEMO_PHOTO_STORAGE_BYTES = 50 * 1024 * 1024
// Reserve for original + both derivatives before decoding or writing anything.
export const DEMO_PHOTO_MAX_RESERVATION = DEMO_PHOTO_MAX_BYTES * 3

export function checkDemoPhotoBytes(size: number) {
  if (!Number.isSafeInteger(size) || size <= 0) throw new OpError(400, 'Choose a non-empty photo file.')
  if (size > DEMO_PHOTO_MAX_BYTES) throw new OpError(413, 'Photos in the browser demo must be 5 MB or smaller.')
}

export type PhotoFormat = 'jpeg' | 'png' | 'webp'
export type PhotoHeader = { format: PhotoFormat; width: number; height: number; mime: string; extension: string }

function dimensions(width: number, height: number, format: PhotoFormat): PhotoHeader | null {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width * height > DEMO_PHOTO_MAX_PIXELS) return null
  const types = {
    jpeg: ['image/jpeg', 'jpg'], png: ['image/png', 'png'], webp: ['image/webp', 'webp'],
  } as const
  return { format, width, height, mime: types[format][0], extension: types[format][1] }
}

/** Read dimensions from the file header before asking an image decoder to allocate pixels. */
export function inspectPhotoHeader(bytes: Uint8Array): PhotoHeader | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (bytes.length >= 24 && ascii(0, 8) === '\x89PNG\r\n\x1a\n' && ascii(12, 16) === 'IHDR') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    return dimensions(view.getUint32(16), view.getUint32(20), 'png')
  }
  if (bytes.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const end = 8 + view.getUint32(4, true)
    if (end > bytes.length || end < 20) return null
    let offset = 12
    let canvas: PhotoHeader | null = null
    let image: PhotoHeader | null = null
    while (offset + 8 <= end) {
      const chunk = ascii(offset, offset + 4)
      const size = view.getUint32(offset + 4, true)
      const data = offset + 8
      if (size > end - data) return null
      if (chunk === 'ANIM' || chunk === 'ANMF') return null
      if (chunk === 'VP8X') {
        if (size < 10 || (bytes[data] & 0x02)) return null
        canvas = dimensions(1 + view.getUint8(data + 4) + (view.getUint8(data + 5) << 8) + (view.getUint8(data + 6) << 16), 1 + view.getUint8(data + 7) + (view.getUint8(data + 8) << 8) + (view.getUint8(data + 9) << 16), 'webp')
        if (!canvas) return null
      } else if (chunk === 'VP8 ') {
        if (size < 10 || bytes[data + 3] !== 0x9d || bytes[data + 4] !== 0x01 || bytes[data + 5] !== 0x2a) return null
        const info = dimensions(view.getUint16(data + 6, true) & 0x3fff, view.getUint16(data + 8, true) & 0x3fff, 'webp')
        if (!info || (image && (image.width !== info.width || image.height !== info.height))) return null
        image = info
      } else if (chunk === 'VP8L') {
        if (size < 5 || bytes[data] !== 0x2f) return null
        const w1 = bytes[data + 1], w2 = bytes[data + 2], w3 = bytes[data + 3], w4 = bytes[data + 4]
        const info = dimensions(1 + w1 + ((w2 & 0x3f) << 8), 1 + ((w2 >> 6) & 3) + (w3 << 2) + ((w4 & 0x0f) << 10), 'webp')
        if (!info || (image && (image.width !== info.width || image.height !== info.height))) return null
        image = info
      }
      offset = data + size + (size & 1)
    }
    if (offset !== end || !image || (canvas && (canvas.width !== image.width || canvas.height !== image.height))) return null
    return image
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    while (offset + 4 <= bytes.length) {
      if (bytes[offset] !== 0xff) return null
      while (bytes[offset] === 0xff) offset++
      const marker = bytes[offset++]
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      if (offset + 2 > bytes.length) return null
      const length = (bytes[offset] << 8) | bytes[offset + 1]
      if (length < 2 || offset + length > bytes.length) return null
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (length < 7) return null
        const height = (bytes[offset + 3] << 8) | bytes[offset + 4]
        const width = (bytes[offset + 5] << 8) | bytes[offset + 6]
        return dimensions(width, height, 'jpeg')
      }
      offset += length
    }
  }
  return null
}
