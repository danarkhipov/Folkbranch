// ZIPs never go to the archive server. Only individual photos use its existing upload path.
// Bound the work across the entire selection, including ZIPs with many irrelevant members.
const MB = 1024 * 1024
const MAX_BATCH = 128 * MB
const MAX_FILE = 40 * MB
const MAX_PHOTOS = 500
const MAX_ENTRIES = 5000
const formats: Record<string, string> = {
  jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', avif: 'avif', gif: 'gif', heic: 'heic', heif: 'heif', tif: 'tiff', tiff: 'tiff',
}

export class PhotoSelectionError extends Error {}

const check = (ok: boolean) => { if (!ok) throw new PhotoSelectionError() }
const checksum = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})

/** Stop on actual bytes even if the directory lied. Feed the decoder small chunks to bound a single expansion too. */
async function unpack(blob: Blob, method: number, size: number, crc: number, signal: AbortSignal) {
  let at = 0
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      if (at >= blob.size) return controller.close()
      const part = blob.slice(at, at + 8192)
      at += part.size
      controller.enqueue(new Uint8Array(await part.arrayBuffer()))
    },
  })
  const reader = (method === 8 ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream).getReader()
  const bytes = new Uint8Array(size)
  let length = 0, sum = -1
  try {
    while (true) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      check(length + value.length <= size)
      bytes.set(value, length)
      length += value.length
      for (let i = 0; i < value.length; i++) sum = (sum >>> 8) ^ checksum[(sum ^ value[i]) & 255]
    }
  } finally { await reader.cancel().catch(() => {}) }
  check(length === size && (~sum >>> 0) === crc)
  return bytes
}

// The archive server keeps unrecognised files as downloads. Do not forward unrelated
// ZIP contents just because they have an image suffix. The server still validates every photo.
function raster(bytes: Uint8Array) {
  const head = String.fromCharCode(...bytes.subarray(0, 12))
  return head.startsWith('\xff\xd8\xff') || head.startsWith('\x89PNG\r\n\x1a\n')
    || (head.startsWith('RIFF') && head.endsWith('WEBP')) || /^GIF8[79]a/.test(head)
    || head.startsWith('II*\0') || head.startsWith('MM\0*')
    || /^ftyp(avif|avis|mif1|msf1|heic|heix|hevc|hevx)$/.test(head.slice(4))
}

async function archive(file: File, out: File[], budget: { bytes: number; packed: number; entries: number }, signal: AbortSignal) {
  const tail = new DataView(await file.slice(-65557).arrayBuffer())
  let end = tail.byteLength - 22
  while (end >= 0 && (tail.getUint32(end, true) !== 0x06054b50 || end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)) end--
  check(end >= 0 && tail.getUint32(end + 4, true) === 0)
  const count = tail.getUint16(end + 10, true)
  const offset = tail.getUint32(end + 16, true)
  const length = tail.getUint32(end + 12, true)
  budget.entries -= count
  check(budget.entries >= 0 && count === tail.getUint16(end + 8, true))
  check(length <= 4 * MB && offset + length === file.size - tail.byteLength + end)
  const dir = new DataView(await file.slice(offset, offset + length).arrayBuffer())
  const decoder = new TextDecoder()
  const before = out.length
  let at = 0
  for (let n = 0; n < count; n++) {
    signal.throwIfAborted()
    const p = at
    check(p + 46 <= length && dir.getUint32(p, true) === 0x02014b50)
    const names = dir.getUint16(p + 28, true)
    at += 46 + names + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true)
    check(at <= length && names <= 4096)
    const path = decoder.decode(new Uint8Array(dir.buffer, p + 46, names))
    const parts = path.split(/[/\\]/)
    const name = parts.at(-1)!
    const ext = name.match(/\.([a-z]+)$/i)?.[1].toLowerCase()
    if (!ext || !Object.hasOwn(formats, ext) || parts.some((s) => !s || s.startsWith('.') || s === '__MACOSX' || /[:\0]/.test(s))) continue
    const method = dir.getUint16(p + 10, true)
    const packed = dir.getUint32(p + 20, true)
    const size = dir.getUint32(p + 24, true)
    const pos = dir.getUint32(p + 42, true)
    budget.bytes -= size
    budget.packed -= packed
    check(size > 0 && size <= MAX_FILE && budget.bytes >= 0 && out.length < MAX_PHOTOS)
    check(!(dir.getUint16(p + 8, true) & 1) && (method === 8 || (method === 0 && size === packed)))
    check(pos + 30 <= offset && packed <= MAX_FILE + MB && budget.packed >= 0)
    const local = new DataView(await file.slice(pos, pos + 30 + names).arrayBuffer())
    check(local.getUint32(0, true) === 0x04034b50 && !(local.getUint16(6, true) & 1) && local.getUint16(8, true) === method)
    check(local.getUint16(26, true) === names && decoder.decode(new Uint8Array(local.buffer, 30)) === path)
    const start = pos + 30 + names + local.getUint16(28, true)
    check(start + packed <= offset)
    const bytes = await unpack(file.slice(start, start + packed), method, size, dir.getUint32(p + 16, true), signal)
    check(raster(bytes))
    out.push(new File([bytes], name, { type: 'image/' + formats[ext] }))
  }
  check(at === length && out.length > before)
}

/** Keep good selections when another file is refused. Each malformed ZIP is rejected as a unit. */
export async function photoSelection(files: File[], signal: AbortSignal) {
  const out: File[] = []
  const budget = { bytes: MAX_BATCH, packed: MAX_BATCH, entries: MAX_ENTRIES }
  let compressed = 0, rejected = 0
  check(files.length <= MAX_PHOTOS)
  for (const file of files) {
    signal.throwIfAborted()
    const start = out.length
    try {
      if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
        compressed += file.size
        check(compressed <= MAX_BATCH)
        await archive(file, out, budget, signal)
      } else {
        const ext = file.name.match(/\.([a-z]+)$/i)?.[1].toLowerCase()
        check((!!ext && Object.hasOwn(formats, ext)) || Object.values(formats).some((type) => file.type === 'image/' + type))
        check(out.length < MAX_PHOTOS && file.size > 0 && file.size <= MAX_FILE)
        out.push(file)
      }
    } catch {
      signal.throwIfAborted()
      out.length = start
      rejected++
    }
  }
  check(out.length > 0)
  return { photos: out, rejected }
}

/** Only a definite refusal of one file allows the next one. A lost answer might mean a committed upload. */
export async function uploadPhotos(selected: File[], signal: AbortSignal, send: (file: File, index: number, count: number) => Promise<{ kind: string; id: string }>) {
  const { photos, rejected } = await photoSelection(selected, signal)
  const added: string[] = []
  let files = 0, failed = rejected, firstFailure: unknown
  for (const [index, file] of photos.entries()) {
    signal.throwIfAborted()
    try {
      const saved = await send(file, index + 1, photos.length)
      if (saved.kind === 'image') added.push(saved.id)
      else if (saved.kind === 'file') files++
      else failed++
    } catch (error) {
      if (![400, 413, 415, 422].includes((error as { status?: number })?.status ?? 0)) throw error
      firstFailure ??= error
      failed++
    }
  }
  signal.throwIfAborted()
  if (!added.length && !files) throw firstFailure ?? new PhotoSelectionError()
  return { added, files, rejected: failed }
}
