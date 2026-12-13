import { OpError } from '../op-error'

const DIRECTORY = 'folkbranch-demo-user-media'
const SAFE_NAME = /^user_[A-Za-z0-9_-]{12}\.(?:thumb|medium)\.webp$|^user_[A-Za-z0-9_-]{12}\.orig\.(?:jpg|png|webp)$/

let memory: Map<string, Uint8Array> | undefined
export function activateTemporaryUploads() { memory = new Map() }

async function directory(create = false) {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle(DIRECTORY, { create })
}

export async function userMediaBytes(name: string): Promise<Uint8Array | null> {
  if (memory) return memory.get(name) ?? null
  if (!SAFE_NAME.test(name)) return null
  let handle: FileSystemFileHandle
  try { handle = await (await directory()).getFileHandle(name) }
  catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') return null
    throw error
  }
  return new Uint8Array(await (await handle.getFile()).arrayBuffer())
}

/** Count every owned file, including failed/undone uploads, before reserving room. */
export async function userMediaUsedBytes() {
  if (memory) return [...memory.values()].reduce((n, bytes) => n + bytes.length, 0)
  let dir: FileSystemDirectoryHandle
  try { dir = await directory() }
  catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') return 0
    throw error
  }
  let bytes = 0
  for await (const [, handle] of dir.entries()) {
    if (handle.kind !== 'file') throw new OpError(507, 'The local photo storage could not be checked safely.')
    bytes += (await handle.getFile()).size
  }
  return bytes
}

export async function userMediaIdExists(id: string) {
  if (memory) return [...memory.keys()].some(name => name.startsWith(id + '.'))
  let dir: FileSystemDirectoryHandle
  try { dir = await directory() }
  catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') return false
    throw error
  }
  for await (const [name] of dir.entries()) if (name.startsWith(`${id}.`)) return true
  return false
}

export async function userMediaAvailableBytes(reservation: number) {
  if (memory) return
  const estimate = await navigator.storage.estimate().catch(() => null)
  if (estimate?.quota !== undefined && estimate.usage !== undefined && estimate.quota - estimate.usage < reservation) {
    throw new OpError(507, 'There is not enough browser storage available for this photo.')
  }
}

export async function stageUserMedia(id: string, files: { name: string; bytes: Uint8Array; type: string }[]) {
  if (memory) {
    const keys = files.map(file => id + '.' + file.name)
    if (keys.some(k => !SAFE_NAME.test(k) || memory!.has(k))) throw new OpError(409, 'Invalid photo name')
    files.forEach((file, i) => memory!.set(keys[i], file.bytes))
    return keys
  }
  const dir = await directory(true)
  const created: string[] = []
  try {
    for (const file of files) {
      const name = `${id}.${file.name}`
      if (!SAFE_NAME.test(name)) throw new Error('Invalid local media filename')
      try {
        await dir.getFileHandle(name)
        throw new OpError(409, 'A local photo file with this id already exists.')
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'NotFoundError') throw error
      }
      const handle = await dir.getFileHandle(name, { create: true })
      created.push(name)
      const writable = await handle.createWritable()
      try {
        await writable.write(new Blob([new Uint8Array(file.bytes)], { type: file.type }))
        await writable.close()
      } catch (error) {
        await writable.abort().catch(() => {})
        throw error
      }
    }
    return created
  } catch (error) {
    await discardUserMedia(created)
    throw error
  }
}

/** Remove only files created for the current uncommitted upload. */
export async function discardUserMedia(names: string[]) {
  if (memory) { for (const name of names) memory.delete(name); return }
  if (!names.length) return
  let dir: FileSystemDirectoryHandle
  try { dir = await directory() }
  catch { return }
  await Promise.all(names.map((name) => dir.removeEntry(name).catch(() => {})))
}
