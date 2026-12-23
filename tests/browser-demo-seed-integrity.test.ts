import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifySeed } from '../lib/browser-demo/seed-integrity'

describe('browser demo seed integrity', () => {
  it('rejects a database paired with media from another build', async () => {
    const database = new TextEncoder().encode('database A')
    const media = new TextEncoder().encode('media A')
    const changed = new TextEncoder().encode('media B')
    const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
    const manifest = { version: 1, database: hash(database), media: hash(media) }
    await expect(verifySeed(manifest, database.buffer, media.buffer)).resolves.toBeUndefined()
    await expect(verifySeed(manifest, database.buffer, changed.buffer)).rejects.toThrow('different versions')
    await expect(verifySeed({}, database.buffer, media.buffer)).rejects.toThrow('Invalid')
  })
})
