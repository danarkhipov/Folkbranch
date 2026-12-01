import { OpError } from '../op-error'

const PACK_NAME = 'folkbranch-demo-media.pack'
const MAX_HEADER = 1024 * 1024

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

/** Read only the requested image from the immutable, visitor-local seed pack. */
export async function readSeedMedia(name: string): Promise<Uint8Array> {
  const root = await navigator.storage.getDirectory()
  const handle = await root.getFileHandle(PACK_NAME).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'NotFoundError') throw new OpError(404, 'Demo media not found')
    throw error
  })
  const file = await handle.getFile()
  if (file.size < 4) throw new Error('The demo media pack is incomplete')
  const length = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0)
  if (length > MAX_HEADER || length + 4 > file.size) throw new Error('The demo media index is invalid')
  const index = JSON.parse(await file.slice(4, 4 + length).text()) as Record<string, { offset: number; size: number }>
  const entry = Object.hasOwn(index, name) ? index[name] : undefined
  if (!entry || !Number.isSafeInteger(entry.offset) || !Number.isSafeInteger(entry.size) || entry.offset < 0 || entry.size < 0 || 4 + length + entry.offset + entry.size > file.size) throw new OpError(404, 'Demo media not found')
  return new Uint8Array(await file.slice(4 + length + entry.offset, 4 + length + entry.offset + entry.size).arrayBuffer())
}
