export type ApiInit = { method?: string; json?: unknown; body?: BodyInit; signal?: AbortSignal; keepalive?: boolean; /** How far the body has got: for files (lib/upload.ts). */ onProgress?: (sent: number, total: number) => void }
export type ApiTransport = (path: string, init?: ApiInit) => Promise<unknown>

let current: ApiTransport | null = null

/** The browser demo installs its transport before mounting the shared screens. */
export function activateApiTransport(transport: ApiTransport) {
  if (current) throw new Error('An API transport is already active')
  current = transport
  return () => { if (current === transport) current = null }
}

export function activeApiTransport() { return current }
