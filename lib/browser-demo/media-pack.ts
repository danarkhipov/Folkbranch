import { OpError } from '../op-error'

const PACK_NAME = 'folkbranch-demo-media.pack'
const MAX_HEADER = 1024 * 1024

let temporary: { file: Blob; language: string } | undefined
export function activateTemporaryMedia(bytes: ArrayBuffer, language: string) {
  temporary = { file: new Blob([bytes]), language }
}

async function seedMediaIndex() {
  if (temporary) return indexOfPack(temporary.file)
  const root = await navigator.storage.getDirectory()
  const handle = await root.getFileHandle(PACK_NAME).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'NotFoundError') throw new OpError(404, 'Demo media not found')
    throw error
  })
  return indexOfPack(await handle.getFile())
}

async function indexOfPack(file: Blob) {
  if (file.size < 4) throw new Error('The demo media pack is incomplete')
  const length = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0)
  if (length > MAX_HEADER || length + 4 > file.size) throw new Error('The demo media index is invalid')
  return { file, start: 4 + length, index: JSON.parse(await file.slice(4, 4 + length).text()) as Record<string, { offset: number; size: number }> }
}

/** Stored before the initial DB import; subsequent visits never overwrite it. */
export async function saveSeedMedia(bytes: ArrayBuffer) {
  const root = await navigator.storage.getDirectory()
  const file = await root.getFileHandle(PACK_NAME, { create: true })
  const writable = await file.createWritable()
  try {
    await writable.write(bytes)
    await writable.close()
  } catch (error) {
    await writable.abort().catch(() => {})
    throw error
  }
}

/** Read the index once for a batch, without loading the rest of the pack. */
export async function readSeedMediaBatch(names: string[]): Promise<{ name: string; bytes: Uint8Array }[]> {
  const { file, start, index } = await seedMediaIndex()
  const selected = names.flatMap((name) => {
    const entry = Object.hasOwn(index, name) ? index[name] : undefined
    if (!entry || !Number.isSafeInteger(entry.offset) || !Number.isSafeInteger(entry.size) || entry.offset < 0 || entry.size < 0 || start + entry.offset + entry.size > file.size) return []
    return [{ name, entry }]
  })
  return Promise.all(selected.map(async ({ name, entry }) => ({ name, bytes: new Uint8Array(await file.slice(start + entry.offset, start + entry.offset + entry.size).arrayBuffer()) })))
}

export async function seedMediaIdExists(id: string) {
  const { index } = await seedMediaIndex()
  return Object.keys(index).some((name) => name.startsWith(`${id}.`))
}

/** A missing single file is an explicit 404 for callers that require it. */
export async function readSeedMedia(name: string): Promise<Uint8Array> {
  const [result] = await readSeedMediaBatch([name])
  if (!result && temporary && /^[A-Za-z0-9_-]+\.(?:orig|medium|thumb)\.(?:jpg|webp|png)$/.test(name)) {
    const response = await fetch(`/browser-demo/seed/${temporary.language}/photos/${name}`)
    if (response.ok) return new Uint8Array(await response.arrayBuffer())
  }
  if (!result) throw new OpError(404, 'Demo media not found')
  return result.bytes
}
