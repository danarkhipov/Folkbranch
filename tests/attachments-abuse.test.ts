// Files a person (or someone with a stolen session) hands the assistant: a small zip must not unpack to gigabytes.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { readAttachmentText, saveAttachment } from '../lib/agent/attachments'
import { gridSize, MAX_CELLS, MAX_UNPACKED, safeSpreadsheet, unpackParts } from '../lib/zip-guard'
import { owner } from './fixture-family'

/** A zip with one stored-by-deflate part; `declared` is the unpacked size the directory claims (a claim is all it is). */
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

const book = (sheet: string, declared?: number) => zip([
  { name: 'xl/workbook.xml', data: Buffer.from('<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>') },
  { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>') },
  { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`), declared },
])
const text = async (buf: Buffer, name = 'таблица.xlsx') => (await saveAttachment(owner, buf, name)).kind

describe('a spreadsheet is unpacked with a hard stop, whatever its directory says', () => {
  it('gives the parts of a plain file, and only the ones a table is read from', () => {
    const z = zip([{ name: 'xl/a.xml', data: Buffer.alloc(1000, 65) }, { name: 'xl/media/image1.png', data: Buffer.alloc(500, 66) }])
    expect(unpackParts(z)!.map((p) => [p.name, p.data.length])).toEqual([['xl/a.xml', 1000]])
  })
  it('stops at the limit when the directory lies, in one part or in all together', () => {
    expect(unpackParts(zip([{ name: 'xl/a.xml', data: Buffer.alloc(MAX_UNPACKED + 1, 32), declared: 1000 }]))).toBeNull()
    expect(unpackParts(zip(Array.from({ length: 3 }, (_, i) => ({ name: `xl/p${i}.xml`, data: Buffer.alloc(MAX_UNPACKED / 2, 32), declared: 10 }))))).toBeNull()
  })
  it('anything that is not a readable zip is refused, never a crash', () => {
    const lost = zip([{ name: 'xl/a.xml', data: Buffer.from('x') }])
    lost.writeUInt32LE(0xfffffff0, lost.length - 6)
    for (const junk of [lost, Buffer.alloc(0), Buffer.from('PK'), Buffer.from('not a zip at all, but long enough to hold a record'), Buffer.alloc(100_000, 0x50)]) expect(safeSpreadsheet(junk)).toBeNull()
  })
  it('a file that claims a thousand bytes and holds far more stays a plain file', async () => {
    expect(await text(book(`<row r="1"><c r="A1"><v>1</v></c></row>${' '.repeat(MAX_UNPACKED)}`, 1000))).toBe('binary')
  })
})

describe('the table is measured before it is laid out', () => {
  it('counts rows and columns as the reader does', () => {
    expect(gridSize('<row r="3"><c r="B3"/><c/></row><row><c/></row>')).toBe(4 * 3)
    expect(gridSize('<x:row><x:c r=\'AA2\'/></x:row>')).toBe(2 * 27)
    expect(gridSize('<sst><si><t>row c</t></si></sst>')).toBe(0)
  })
  it.each([
    ['one cell in the far corner', '<row r="1048576"><c r="XFD1048576"><v>1</v></c></row>'],
    ['a million bare rows and one wide one', `${'<row/>'.repeat(MAX_CELLS / 1000 + 1)}<row><c r="ALM${MAX_CELLS / 1000 + 2}"/></row>`],
    ['an address hidden behind an entity', '<row r="1"><c r="&#88;FD1048576"/></row>'],
    ['an address hidden behind a comment', '<row r="1"><!-- <c \' --><c r="XFD1048576"/><!-- \' --></row>'],
  ])('%s is kept as a plain file', async (_name, sheet) => {
    expect(await text(book(sheet))).toBe('binary')
  })
  it('one long value repeated in every cell does not become gigabytes of text', async () => {
    const z = zip([
      ...[['xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'],
        ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
        ['xl/sharedStrings.xml', `<sst><si><t>${'ы'.repeat(500_000)}</t></si></sst>`],
        ['xl/worksheets/sheet1.xml', `<worksheet><sheetData>${'<row><c t="s"><v>0</v></c></row>'.repeat(5000)}</sheetData></worksheet>`]].map(([name, data]) => ({ name, data: Buffer.from(data) })),
    ])
    expect(await text(z)).toBe('binary')
  })
  it('an ordinary table still becomes text', async () => {
    expect(await text(fs.readFileSync(path.join(__dirname, 'fixtures/small-table.xlsx')))).toBe('text')
    const a = await saveAttachment(owner, book('<row r="1"><c r="A1"><v>1890</v></c><c r="C1"><v>5</v></c></row><row r="3"><c r="B3"><v>7</v></c></row>'), 'годы.xlsx')
    expect((await readAttachmentText(owner, a.id)).text).toBe('"1890","","5"\n"","",""\n"","7",""')
  })
})
