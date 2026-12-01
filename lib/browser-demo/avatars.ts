import type { Graph } from '../types'
import { BrowserDemoClient } from './client'

let local: Map<string, string> | null = null

/** Resolve the fictional seed portraits before mounting the shared graph. */
export async function prepareDemoAvatars(client: BrowserDemoClient, graph: Graph) {
  const ids = [...new Set(graph.persons.map((person) => person.avatarMediaId).filter((id): id is string => !!id))]
  const next = new Map<string, string>()
  try {
    for (const id of ids) {
      try {
        const bytes = await client.request<Uint8Array>({ type: 'media.read', filename: `${id}.thumb.webp` })
        next.set(id, URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/webp' })))
      } catch (error) {
        if ((error as { status?: number })?.status !== 404) throw error
      }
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
