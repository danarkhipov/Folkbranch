import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertOwnedPreviewOutput } from '../scripts/landing-preview-output.mjs'

const MARKER = '.browser-preview-manifest.json'
const KIND = 'folkbranch-local-browser-preview-v1'
let temporary: string | undefined

afterEach(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true })
  temporary = undefined
})

async function generatedOutput() {
  temporary = await mkdtemp(path.join(tmpdir(), 'folkbranch-preview-output-test-'))
  const output = path.join(temporary, 'generated')
  await mkdir(output)
  const bytes = Buffer.from('landing-owned')
  await writeFile(path.join(output, 'index.html'), bytes)
  const files = { 'index.html': { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } }
  await writeFile(path.join(output, MARKER), JSON.stringify({ kind: KIND, files }))
  return output
}

describe('generated landing preview output safety', () => {
  it('refuses replacement and preserves an added user file', async () => {
    const output = await generatedOutput()
    const added = path.join(output, 'keep-me.txt')
    await writeFile(added, 'user data')

    await expect(assertOwnedPreviewOutput(output, MARKER, KIND)).rejects.toThrow(/added, changed, or missing files/)
    expect(await readFile(added, 'utf8')).toBe('user data')
  })

  it('refuses symlinks instead of omitting them from the generated manifest', async () => {
    const output = await generatedOutput()
    const target = path.join(temporary!, 'outside.txt')
    const link = path.join(output, 'outside-link.txt')
    await writeFile(target, 'outside')
    await symlink(target, link)

    await expect(assertOwnedPreviewOutput(output, MARKER, KIND)).rejects.toThrow(/not a regular file or directory/)
    expect(await readFile(target, 'utf8')).toBe('outside')
  })
})
