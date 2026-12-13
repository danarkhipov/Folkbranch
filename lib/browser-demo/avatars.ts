import type { Graph } from '../types'
import { BrowserDemoClient } from './client'

let local: Map<string, string> | null = null

/** Resolve the fictional seed portraits before mounting the shared graph. */
export async function prepareDemoAvatars(client: BrowserDemoClient, graph: Graph, temporary = false) {
  const filename = (id: string) => temporary ? `${id}.avatar.webp` : `${id}.thumb.webp`
  const ids = [...new Set(graph.persons.map((person) => person.avatarMediaId).filter((id): id is string => !!id))]
  const next = new Map<string, string>()
  try {
    let files: { name: string; bytes: Uint8Array }[] = []
    try {
      if (ids.length) files = await client.request({ type: 'media.readMany', filenames: ids.map(filename) })
    } catch (error) {
      if ((error as { status?: number })?.status !== 404) throw error
    }
    const byName = new Map(files.map((file) => [file.name, file.bytes]))
    for (const id of ids) {
      const bytes = byName.get(filename(id))
      if (bytes) next.set(id, URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/webp' })))
    }
  } catch (error) {
    for (const url of next.values()) URL.revokeObjectURL(url)
    throw error
  }
  local = next
  return () => {
    if (local === next) local = null
    for (const url of next.values()) URL.revokeObjectURL(url)
  }
}

/** null means server mode; undefined means the demo has no saved portrait. */
export function demoAvatar(id: string): string | null | undefined {
  return local ? local.get(id) : null
}
