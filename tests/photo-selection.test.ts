import { crc32, deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { PhotoSelectionError, photoSelection, uploadPhotos } from '../lib/photos/selection'

const signal = new AbortController().signal
const sample = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const image = (name: string) => new File([sample], name, { type: 'image/png' })

// A small archive with control over the local header, central directory and compressed payload.
function zip(...parts: { name: string; stored?: boolean; corrupt?: boolean; encrypted?: boolean; disguised?: boolean; expanded?: number }[]) {
  const contents: Buffer[] = [], entries: Buffer[] = []
  let start = 0
  for (const part of parts) {
    const title = Buffer.from(part.name)
    const payload = part.expanded ? Buffer.alloc(part.expanded, 3) : part.disguised ? Buffer.alloc(sample.length, 65) : sample
    const data = part.stored ? payload : deflateRawSync(payload)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(part.encrypted ? 1 : 0, 6)
    local.writeUInt16LE(part.stored ? 0 : 8, 8)
    local.writeUInt32LE(part.corrupt ? 0 : crc32(payload), 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(sample.length, 22)
    local.writeUInt16LE(title.length, 26)
    const header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50)
    local.copy(header, 6, 4)
    header.writeUInt32LE(start, 42)
    entries.push(header, title)
    contents.push(local, title, data)
    start += local.length + title.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(parts.length, 8)
  end.writeUInt16LE(parts.length, 10)
  end.writeUInt32LE(Buffer.concat(entries).length, 12)
  end.writeUInt32LE(start, 16)
  return new File([Buffer.concat([...contents, ...entries, end])], 'photos.ZIP')
}

describe('person photo imports', () => {
  it('keeps the original bytes and order, flattens folders and skips hidden files, unsafe paths and nested archives', async () => {
    const input = zip({ name: '1932/park.png' }, { name: '../outside.png' }, { name: '__MACOSX/._a.png' },
      { name: 'backup.zip' }, { name: 'a.svg' }, { name: '/outside.png' }, { name: '1933/walk.PNG', stored: true })
    const { photos } = await photoSelection([image('first.png'), input], signal)
    expect(photos.map((file) => file.name)).toEqual(['first.png', 'park.png', 'walk.PNG'])
    for (const file of photos) expect(Buffer.from(await file.arrayBuffer())).toEqual(sample)
  })
  it.each([{ expanded: 3_000_000 }, { encrypted: true }, { corrupt: true }, { disguised: true }])('refuses the whole ZIP before sending its first photo for %j', async (defect) => {
    const sent: string[] = []
    const input = zip({ name: 'first.png' }, { name: 'last.png', ...defect })
    await expect(uploadPhotos([input], signal, async (file) => {
      sent.push(file.name)
      return { kind: 'image', id: file.name }
    })).rejects.toBeInstanceOf(PhotoSelectionError)
    expect(sent).toEqual([])
  })
  it('does not admit more than 500 files across the selection', async () => {
    const files = Array<File>(501).fill(image('photo.png'))
    await expect(photoSelection(files, signal)).rejects.toBeInstanceOf(PhotoSelectionError)
  })
  it('keeps the good files on both sides of a bad file, with their progress positions', async () => {
    const sent: string[] = []
    const result = await uploadPhotos([image('one.png'), zip({ name: 'bad.png' }, { name: 'two.png' }), new File(['x'], 'broken.zip')], signal, async (file, index, count) => {
      sent.push(`${file.name} ${index}/${count}`)
      if (file.name === 'bad.png') throw Object.assign(new Error(), { status: 400 })
      return { kind: 'image', id: file.name }
    })
    expect(sent).toEqual(['one.png 1/3', 'bad.png 2/3', 'two.png 3/3'])
    expect(result).toEqual({ added: ['one.png', 'two.png'], files: 0, rejected: 2 })
  })
  it('counts a retained HEIC without offering it to the viewer or asking for another upload', async () => {
    const file = new File(['ftypheic'], 'walk.heic', { type: 'image/heic' })
    const saved = await uploadPhotos([file], signal, async () => ({ id: 'walk', kind: 'file' }))
    expect(saved).toEqual({ added: [], files: 1, rejected: 0 })
  })
  it('never resends a photo or moves on if the previous answer is uncertain', async () => {
    const sent: string[] = []
    const unknown = Object.assign(new Error(), { status: 503 })
    await expect(uploadPhotos([image('one.png'), image('two.png')], signal, async (file) => {
      sent.push(file.name)
      throw unknown
    })).rejects.toBe(unknown)
    expect(sent).toEqual(['one.png'])
  })
  it('cancels between requests without opening the viewer', async () => {
    const stop = new AbortController(), sent: string[] = []
    await expect(uploadPhotos([image('one.png'), image('two.png')], stop.signal, async (file) => {
      sent.push(file.name)
      stop.abort()
      return { kind: 'image', id: file.name }
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(sent).toEqual(['one.png'])
  })
})
