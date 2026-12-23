// A spreadsheet is a zip, and a small zip can unpack to gigabytes. The sizes a zip declares for its parts are read
// from its directory before anything is unpacked, so a file that would not fit in memory is refused unread.

/** The most a spreadsheet may unpack to, in all and in any one part. A genealogy table of a hundred thousand rows is far below this. */
export const MAX_UNPACKED = 200 * 1024 * 1024
export const MAX_PART = 100 * 1024 * 1024

/** Total and largest declared unpacked size of a zip's parts; null when the directory cannot be read as a zip. */
export function declaredSizes(buf: Buffer): { total: number; largest: number; parts: number } | null {
  // The end-of-directory record sits within the last 64 KB + 22 bytes.
  const from = Math.max(0, buf.length - 22 - 0xffff)
  let eocd = -1
  for (let i = buf.length - 22; i >= from; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return null
  const parts = buf.readUInt16LE(eocd + 10)
  let at = buf.readUInt32LE(eocd + 16)
  let total = 0, largest = 0
  for (let n = 0; n < parts; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return null
    const size = buf.readUInt32LE(at + 24)
    total += size
    largest = Math.max(largest, size)
    at += 46 + buf.readUInt16LE(at + 28) + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
  }
  return { total, largest, parts }
}

/** Whether a zip is safe to unpack in memory. A 4 GB part (a zip64 marker) is never safe. */
export const safeToUnpack = (buf: Buffer) => {
  const d = declaredSizes(buf)
  return !!d && d.total <= MAX_UNPACKED && d.largest <= MAX_PART
}
