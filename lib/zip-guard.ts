// A spreadsheet is a zip, and a small zip can unpack to gigabytes. The sizes a zip declares for its parts are only a
// claim, so nothing here trusts them: each part is unpacked by us with a hard stop, the table inside is measured before
// it is laid out in memory (one filled cell in the far corner makes a grid of billions), and the reader gets a new zip
// holding only the parts that passed.
import { crc32, inflateRawSync } from 'node:zlib'

/** The most a spreadsheet's text may unpack to, all parts together: tens of thousands of filled rows. Reading it takes some ten times as much, and the container's heap is 256 MB. */
export const MAX_UNPACKED = 16 * 1024 * 1024
/** Rows times columns, empty ones included: the reader makes a place for each. */
export const MAX_CELLS = 1_000_000
/** The parts a spreadsheet is made of: sheets, styles, words. Thousands of them are not a table. */
const MAX_PARTS = 5000

interface Part { name: string; data: Buffer }

/** The parts the reader looks at, unpacked; null when this is not a readable zip or it unpacks past the limit. */
export function unpackParts(buf: Buffer, limit = MAX_UNPACKED): Part[] | null {
  // The end-of-directory record sits within the last 64 KB + 22 bytes.
  const from = Math.max(0, buf.length - 22 - 0xffff)
  let eocd = -1
  for (let i = buf.length - 22; i >= from; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return null
  const count = buf.readUInt16LE(eocd + 10)
  if (count > MAX_PARTS) return null
  let at = buf.readUInt32LE(eocd + 16)
  let left = limit
  const parts: Part[] = []
  for (let n = 0; n < count; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return null
    const method = buf.readUInt16LE(at + 10), packed = buf.readUInt32LE(at + 20)
    const nameLength = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42)
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength)
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32)
    // Pictures, printer settings and the file's own description are not read, so they are not unpacked either.
    if (!/^xl\/.*\.xml(\.rels)?$/.test(name)) continue
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) return null
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    if (start + packed > buf.length) return null
    const raw = buf.subarray(start, start + packed)
    let data: Buffer
    try {
      if (method === 0) data = raw
      else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: Math.max(1, left) })
      else return null
    } catch {
      return null
    }
    left -= data.length
    if (left < 0) return null
    parts.push({ name, data })
  }
  return parts
}

/** "AB12" as [row, column]; null for anything else. */
function address(ref: string): [number, number] | null {
  const m = /^([A-Z]{1,3})(\d{1,7})$/.exec(ref)
  return m && [Number(m[2]), [...m[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)]
}

/**
 * How many places a sheet's table takes, counted the way the reader counts: a row or a cell with no address follows the one
 * before it. Null when the text is not plain enough to be sure (a comment, an unclosed quote, an address that is not one).
 */
export function gridSize(xml: string): number | null {
  if (xml.includes('<!')) return null
  let rows = 0, columns = 0, row = 0, column = 0
  for (let i = xml.indexOf('<'); i >= 0; i = xml.indexOf('<', i)) {
    if (xml[i + 1] === '?') {
      i = xml.indexOf('?>', i)
      if (i < 0) return null
      continue
    }
    // To the end of the tag; a quoted value may hold the sign that ends one.
    let end = i + 1
    for (; end < xml.length && xml[end] !== '>'; end++) {
      if (xml[end] !== '"' && xml[end] !== "'") continue
      end = xml.indexOf(xml[end], end + 1)
      if (end < 0) return null
    }
    const kind = /^(?:[\w.-]+:)?(c|row)(?=[\s/>"']|$)/.exec(xml.slice(i + 1, Math.min(end, i + 40)))?.[1]
    if (kind) {
      if (end - i > 4000) return null
      const refs = [...xml.slice(i, end).matchAll(/(?<![\w.-])r\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S*))/g)].map((m) => m[1] ?? m[2] ?? m[3])
      if (refs.length > 1) return null
      if (kind === 'row') {
        row = refs.length ? Number(refs[0]) : rows + 1
        column = 0
        if (!Number.isInteger(row) || row < 1) return null
      } else {
        const at = refs.length ? address(refs[0]) : [row || 1, column + 1]
        if (!at) return null
        ;[row, column] = at
      }
      rows = Math.max(rows, row)
      columns = Math.max(columns, column)
    }
    i = end
  }
  return rows * Math.max(columns, 1)
}

/** The same parts as a zip with nothing packed: what it says about itself is true, because we wrote it. */
function plainZip(parts: Part[]): Buffer {
  const locals: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const { name, data } of parts) {
    const title = Buffer.from(name)
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0)
    common.writeUInt32LE(crc32(data), 10)
    common.writeUInt32LE(data.length, 14)
    common.writeUInt32LE(data.length, 18)
    common.writeUInt16LE(title.length, 22)
    locals.push(Buffer.from('PK\x03\x04'), common, title, data)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(offset, 10)
    central.push(Buffer.from('PK\x01\x02\x14\x00'), common, tail, title)
    offset += 30 + title.length + data.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(parts.length, 8)
  end.writeUInt16LE(parts.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, directory, end])
}

/** The spreadsheet made safe to read whole in memory, or null when it is not. */
export function safeSpreadsheet(buf: Buffer): Buffer | null {
  const parts = unpackParts(buf)
  if (!parts?.length) return null
  for (const p of parts) {
    // The words of the table and its styles hold no cells; which part is the sheet is the file's own word, so all are measured.
    const size = gridSize(p.data.toString('utf8'))
    if (size === null || size > MAX_CELLS) return null
  }
  return plainZip(parts)
}
