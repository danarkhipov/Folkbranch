import type { BrowserDemoClient } from './client'

let active: BrowserDemoClient | null = null
const urls = new Map<string, string>()
const pending = new Map<string, Promise<string>>()
const EMPTY_DEMO_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='

export function activateDemoMedia(client: BrowserDemoClient) {
  if (active) throw new Error('Demo media is already active')
  active = client
  return () => {
    if (active !== client) return
    active = null
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
    pending.clear()
  }
}

/** Direct img consumers may only use an already-loaded local file in preview. */
export function demoMediaUrl(id: string, size: 'thumb' | 'medium' | 'orig'): string {
  if (size !== 'orig') {
    const cached = urls.get(`${id}.${size}.webp`)
    if (cached) return cached
  }
  return EMPTY_DEMO_IMAGE
}

/** Resolve stored media IDs locally; never send a page's image URL to a server. */
export async function resolveDemoFileUrl(url: string): Promise<string> {
  const match = /^\/api\/v1\/media\/([a-zA-Z0-9_-]+)\/file(?:\?size=(thumb|medium))?$/.exec(url)
  if (!active || !match) return ''
  const filename = `${match[1]}.${match[2] ?? 'medium'}.webp`
  const cached = urls.get(filename)
  if (cached) return cached
  const existing = pending.get(filename)
  if (existing) return existing
  const client = active
  const loading = (async () => {
    try {
      const bytes = await client.request<Uint8Array>({ type: 'media.read', filename })
      if (active !== client) return ''
      const local = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/webp' }))
      urls.set(filename, local)
      return local
    } catch (error) {
      if ((error as { status?: number })?.status === 404) return ''
      throw error
    } finally {
      if (active === client) pending.delete(filename)
    }
  })()
  pending.set(filename, loading)
  return loading
}
