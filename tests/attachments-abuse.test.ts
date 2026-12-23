// Files a person (or someone with a stolen session) hands the assistant: a small zip must not unpack to gigabytes.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { saveAttachment } from '../lib/agent/attachments'
import { declaredSizes, MAX_PART, MAX_UNPACKED, safeToUnpack } from '../lib/zip-guard'
import { owner } from './fixture-family'

/** A zip with one stored-by-deflate part; `declared` is the unpacked size the directory claims (the guard reads the claim). */
function zip(parts: { name: string; data: Buffer; declared?: number }[]) {
  const locals: Buffer[] = [], centrals: Buffer[] = []
  let offset = 0
  for (const p of parts) {
    const packed = zlib.deflateRawSync(p.data)
    const name = Buffer.from(p.name)
    const size = p.declared ?? p.data.length
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(size, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42)
    locals.push(local, name, packed)
    centrals.push(central, name)
    offset += 30 + name.length + packed.length
  }
  const dir = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, dir, end])
}

describe('a zip is measured before it is unpacked', () => {
  it('reads the declared sizes of every part', () => {
    const z = zip([{ name: 'a.xml', data: Buffer.alloc(1000, 65) }, { name: 'b.xml', data: Buffer.alloc(500, 66) }])
    expect(declaredSizes(z)).toEqual({ total: 1500, largest: 1000, parts: 2 })
    expect(safeToUnpack(z)).toBe(true)
  })
  it('refuses a part, or a total, past the limits, and anything that is not a zip', () => {
    expect(safeToUnpack(zip([{ name: 'bomb.xml', data: Buffer.from('x'), declared: MAX_PART + 1 }]))).toBe(false)
    expect(safeToUnpack(zip(Array.from({ length: 3 }, (_, i) => ({ name: `p${i}.xml`, data: Buffer.from('x'), declared: MAX_UNPACKED / 2 }))))).toBe(false)
    expect(safeToUnpack(zip([{ name: 'big.xml', data: Buffer.from('x'), declared: 0xffffffff }]))).toBe(false)
    for (const junk of [Buffer.alloc(0), Buffer.from('PK'), Buffer.from('not a zip at all, but long enough to hold a record'), Buffer.alloc(100_000, 0x50)]) expect(safeToUnpack(junk)).toBe(false)
  })
  it('a directory that lies about where it is does not crash the reader', () => {
    const z = zip([{ name: 'a.xml', data: Buffer.from('x') }])
    z.writeUInt32LE(0xfffffff0, z.length - 6)
    expect(declaredSizes(z)).toBeNull()
  })
  it('a spreadsheet that would unpack to gigabytes is kept as a plain file, not read into memory', async () => {
    const bomb = zip([{ name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<x/>'), declared: 3 * 1024 ** 3 }])
    const a = await saveAttachment(owner, bomb, 'таблица.xlsx')
    expect(a.kind).toBe('binary')
  })
  it('a real small spreadsheet still becomes text', async () => {
    const a = await saveAttachment(owner, fs.readFileSync(path.join(__dirname, 'fixtures/small-table.xlsx')), 'люди.xlsx')
    expect(a.kind).toBe('text')
  })
})
