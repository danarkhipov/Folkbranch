import { inspectPhotoHeader } from './upload-contract'

/** Use the bounded viewer image for unfamiliar formats, very large scans or dimensions beyond common canvas limits. */
export async function originalPhoto(url: string, signal: AbortSignal): Promise<Blob | null> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error('Original unavailable')
  const max = 40 * 1024 * 1024
  if (Number(response.headers.get('content-length')) > max) { await response.body?.cancel(); return null }
  const file = await response.blob()
  if (file.size > max) return null
  const size = inspectPhotoHeader(new Uint8Array(await file.arrayBuffer()))
  return size && Math.max(size.width, size.height) <= 8192 ? file : null
}

type Bounds = { x: number; y: number; width: number; height: number }

/** The crop is expressed in pixels in the rotated image. Draw it directly into the output canvas,
 * without an additional full-size canvas or a second resampling of the original. */
export function copyFrame(width: number, height: number, turns: number, area: Bounds) {
  const x = [0, height, width, 0][turns]
  const y = [0, 0, height, width][turns]
  const w = Math.min(area.width, (turns % 2 ? height : width) - area.x)
  const h = Math.min(area.height, (turns % 2 ? width : height) - area.y)
  if (w < 1 || h < 1 || area.x < 0 || area.y < 0 || w * h > 16_000_000) throw new Error('Invalid crop')
  return { x: x - area.x, y: y - area.y, width: w, height: h }
}

export async function photoCopy(image: HTMLImageElement, turns: number, area: Bounds) {
  const frame = copyFrame(image.naturalWidth, image.naturalHeight, turns, area)
  const canvas = document.createElement('canvas')
  canvas.width = frame.width
  canvas.height = frame.height
  try {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    context.translate(frame.x, frame.y)
    context.rotate(turns * Math.PI / 2)
    context.drawImage(image, 0, 0)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob?.size) throw new Error('Image unavailable')
    return blob
  } finally { canvas.width = canvas.height = 0 }
}
