import { createHash, createHmac } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { decryptBackup, encryptBackup, unlock } from './backup-cipher'

export type SnapshotKey = ReturnType<typeof unlock>
export type ObjectFile = { path: string; size: number; sha256: string }
// Leave room for the encryption envelope below FAT32's 4 GiB per-file limit.
const PART = 1024 ** 3
function* parts(hash: string, size: number, keys?: SnapshotKey) {
  for (let start = 0; start < size || start === 0; start += PART) {
    const id = hash + ':' + start
    const digest = keys ? createHmac('sha256', keys.key) : createHash('sha256')
    yield { name: digest.update('object:' + id).digest('hex'), start, end: Math.min(start + PART, size) - 1 }
  }
}

// FAT32 also limits directory entries. Keep two hex digits per bucket.
function objectPath(dir: string, name: string) {
  return path.join(/*turbopackIgnore: true*/ dir, name.slice(0, 2), name)
}

export function objectWriter(dir: string, staging: string, refs: Set<string>, box?: string) {
  const buckets = new Set<string>()
  const keys = box ? unlock(box) : undefined
  return async (file: string, size: number) => {
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    const sha256 = hash.digest('hex')
    for (const { name, start, end } of parts(sha256, size, keys)) {
      if (refs.has(name)) continue
      refs.add(name)
      const target = objectPath(dir, name)
      const bucket = path.dirname(target)
      if (!buckets.has(bucket)) {
        await fs.mkdir(bucket, { recursive: true, mode: 0o700 })
        if (!(await fs.lstat(bucket)).isDirectory()) throw new Error('Invalid object folder')
        buckets.add(bucket)
      }
      try {
        if (!(await fs.lstat(target)).isFile()) throw new Error('Invalid backup object')
        continue
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
      }
      const tmp = path.join(/*turbopackIgnore: true*/ staging, name + '.part')
      const out = createWriteStream(tmp, { mode: 0o600, flags: 'wx', flush: true })
      const input = createReadStream(file, size ? { start, end } : {})
      if (box) await pipeline(input, source => encryptBackup(source, box), out)
      else await pipeline(input, out)
      await fs.rename(tmp, target)
    }
    return { size, sha256 }
  }
}

export async function* objectSource(dir: string, item: ObjectFile, keys?: SnapshotKey) {
  for (const { name } of parts(item.sha256, item.size, keys)) {
    const file = objectPath(dir, name)
    yield* keys ? decryptBackup(file, { keys }) : createReadStream(file)
  }
}

// The public reference list contains only opaque object IDs, so rotation also works after a password change.
const checksum = (s: string) => createHash('sha256').update(s).digest('hex')
export async function writeRefs(dir: string, refs: Set<string>) {
  const data = [...refs].join('\n')
  const file = path.join(/*turbopackIgnore: true*/ dir, 'refs')
  await fs.writeFile(file, data, { flag: 'wx', mode: 0o600, flush: true })
  if (await fs.readFile(file, 'utf8') !== data) throw new Error('Reference write failed')
  return checksum(data)
}

export async function rotate(dir: string, objects: string, dates: string[], keep: number) {
  const live = new Set<string>()
  for (const date of dates.slice(0, keep)) {
    const data = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir, date, 'refs'), 'utf8')
    if (!date.endsWith('-' + checksum(data))) throw new Error('Damaged object list')
    for (const name of data.split('\n')) live.add(name)
  }
  // An interruption can leave unreferenced bytes, never a published snapshot without its data.
  for (const date of dates.slice(keep)) {
    const old = path.join(/*turbopackIgnore: true*/ dir, date)
    await fs.rename(old, old + '.part')
    await fs.rm(old + '.part', { recursive: true })
  }
  for (const bucket of await fs.readdir(objects, { withFileTypes: true })) {
    if (!bucket.isDirectory() || !/^[a-f0-9]{2}$/.test(bucket.name)) continue
    for (const name of await fs.readdir(path.join(/*turbopackIgnore: true*/ objects, bucket.name))) {
      if (name.startsWith(bucket.name) && /^[a-f0-9]{64}$/.test(name) && !live.has(name)) await fs.unlink(objectPath(objects, name))
    }
  }
}

// Browser folder uploads are a sequence of fixed-width ASCII name and size fields followed by file bytes.
// No client paths are accepted. Only the database bundle and content-addressed objects can be staged.
export async function unpackFolder(upload: string, dir: string, encrypted: boolean) {
  const input = await fs.open(upload, 'r')
  const index = encrypted ? 'index.fbk' : 'index.zip'
  try {
    const { size } = await input.stat()
    const header = Buffer.alloc(80)
    let offset = 0
    let count = 0
    while (offset < size) {
      if (++count > 200000 || (await input.read(header, 0, 80, offset)).bytesRead !== 80) throw new Error()
      offset += 80
      const name = header.toString('latin1', 0, 64).trimEnd()
      const length = Number(header.toString('latin1', 64))
      if ((name !== index && !/^[a-f0-9]{64}$/.test(name)) || !Number.isSafeInteger(length) || length < 0 || offset + length > size) throw new Error()
      const file = name === index ? path.join(/*turbopackIgnore: true*/ dir, name) : objectPath(dir, name)
      if (name !== index) await fs.mkdir(path.dirname(file), { recursive: true })
      if (length) await pipeline(createReadStream(upload, { start: offset, end: offset + length - 1 }), createWriteStream(file, { flags: 'wx', mode: 0o600 }))
      else await fs.writeFile(file, '', { flag: 'wx', mode: 0o600 })
      offset += length
    }
    return path.join(/*turbopackIgnore: true*/ dir, index)
  } finally { await input.close() }
}
