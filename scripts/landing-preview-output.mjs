import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import path from 'node:path'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

// Validate and read the same descriptor, even if the directory entry changes.
async function readRegular(file) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    if (!(await handle.stat()).isFile()) throw new Error('Expected a regular preview file')
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

export async function collectPreviewFiles(directory, prefix = '') {
  const files = {}
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name)
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) Object.assign(files, await collectPreviewFiles(full, relative))
    else if (entry.isFile()) {
      const bytes = await readRegular(full)
      files[relative] = { bytes: bytes.length, sha256: sha256(bytes) }
    } else throw new Error(`Refusing generated output entry that is not a regular file or directory: ${relative}`)
  }
  return files
}

const canonical = (files) => Object.fromEntries(Object.keys(files).sort().map((name) => [name, files[name]]))

/** Return false for a missing target; refuse replacement unless every existing byte is generator-owned. */
export async function assertOwnedPreviewOutput(output, markerFile, markerKind) {
  let info
  try { info = await lstat(output) }
  catch (error) { if (error?.code === 'ENOENT') return false; throw error }
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`Refusing to replace non-directory or symlink output at ${output}`)

  const markerPath = path.join(output, markerFile)
  const data = await readRegular(markerPath).catch(cause => {
    throw new Error(`Refusing to replace output without an owned manifest at ${output}`, { cause })
  })
  const marker = JSON.parse(data.toString('utf8'))
  if (marker.kind !== markerKind || !marker.files || typeof marker.files !== 'object') throw new Error(`Refusing to replace output with an unknown manifest at ${output}`)

  const actual = await collectPreviewFiles(output)
  delete actual[markerFile]
  assert.deepEqual(canonical(actual), canonical(marker.files), `Refusing to replace output with added, changed, or missing files at ${output}`)
  return true
}
