import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scrypt } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { seal, unseal } from '../sealed'

const purpose = 'full-backup-v1'
const block = 1024 * 1024
// Fixed v1 header: magic, version, log2(N), r, p, 16-byte schedule salt, 16-byte per-file HKDF salt.
// Accept only these parameters before doing any work on an uploaded file.
const prefix = Buffer.from([70, 66, 75, 80, 1, 16, 8, 1])
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 32, { N: 2 ** prefix[5], r: prefix[6], p: prefix[7], maxmem: 96 * block },
    (error, key) => error ? reject(error) : resolve(key))
})

export async function protect(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return seal(Buffer.concat([salt, key]).toString('base64'), purpose)
}

export function unlock(box: string): { salt: Buffer; key: Buffer } {
  const secret = unseal(box, purpose)
  if (!secret) throw new Error('Backup key unavailable')
  const bytes = Buffer.from(secret, 'base64')
  return { salt: bytes.subarray(0, 16), key: bytes.subarray(16) }
}

const fileKey = (key: Buffer, header: Buffer) => Buffer.from(hkdfSync('sha256', key, header.subarray(24), purpose, 32))
function nonce(index: number) {
  const iv = Buffer.alloc(12)
  iv.writeBigUInt64BE(BigInt(index), 4)
  return iv
}

// Each authenticated record binds its header, length and position. A mandatory empty record ends the stream.
export async function* encryptBackup(source: AsyncIterable<Buffer>, box: string) {
  const keys = unlock(box)
  const header = Buffer.concat([prefix, keys.salt, randomBytes(16)])
  const key = fileKey(keys.key, header)
  yield header
  let index = 0
  const buf = Buffer.allocUnsafe(block)
  let used = 0
  function record(size: number) {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(size)
    const cipher = createCipheriv('aes-256-gcm', key, nonce(index++))
    cipher.setAAD(Buffer.concat([header, length]))
    return Buffer.concat([length, cipher.update(buf.subarray(0, size)), cipher.final(), cipher.getAuthTag()])
  }
  for await (const chunk of source) {
    for (let offset = 0; offset < chunk.length;) {
      const n = chunk.copy(buf, used, offset)
      used += n
      offset += n
      if (used === block) { yield record(used); used = 0 }
    }
  }
  if (used) yield record(used)
  yield record(0)
}

export async function* decryptBackup(file: string, secret: { password: string } | { box: string } | { keys: ReturnType<typeof unlock> }, onKey?: (keys: ReturnType<typeof unlock>) => void) {
  const input = await fs.open(file, 'r')
  const read = async (size: number) => {
    const buf = Buffer.allocUnsafe(size)
    let n = 0
    while (n < size) {
      const { bytesRead } = await input.read(buf, n, size - n, null)
      if (!bytesRead) throw new Error('Incomplete copy')
      n += bytesRead
    }
    return buf
  }
  try {
    const header = await read(40)
    if (!header.subarray(0, 8).equals(prefix)) throw new Error('Unknown format')
    const salt = header.subarray(8, 24)
    const keys = 'keys' in secret ? secret.keys : 'box' in secret ? unlock(secret.box) : { salt, key: await derive(secret.password, salt) }
    if (!salt.equals(keys.salt)) throw new Error('Wrong salt')
    onKey?.(keys)
    const key = fileKey(keys.key, header)
    for (let index = 0; ; index++) {
      const length = await read(4)
      const size = length.readUInt32BE()
      if (size > block) throw new Error('Invalid length')
      const bytes = await read(size + 16)
      const cipher = createDecipheriv('aes-256-gcm', key, nonce(index))
      cipher.setAAD(Buffer.concat([header, length]))
      cipher.setAuthTag(bytes.subarray(size))
      const plain = Buffer.concat([cipher.update(bytes.subarray(0, size)), cipher.final()])
      if (!size) {
        if ((await input.read(Buffer.alloc(1))).bytesRead) throw new Error('Unexpected data')
        return
      }
      yield plain
    }
  } finally { await input.close() }
}

export async function decryptTo(file: string, output: string, secret: { password: string } | { box: string }) {
  let keys: ReturnType<typeof unlock> | undefined
  await pipeline(decryptBackup(file, secret, k => { keys = k }), createWriteStream(output, { mode: 0o600, flags: 'wx' }))
  return keys
}
