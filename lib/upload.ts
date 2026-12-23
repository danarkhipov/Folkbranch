// Sending a file, with how far it has got and a way to stop it: `fetch` tells neither, so this is XMLHttpRequest, with the
// same handshake as every other request (lib/sync/version.ts). And the uploads on their way, for whoever shows them.
import { reportServer } from './sync/restarting'
import { CLIENT_HEADER, clientHeader, parseServer, SERVER_HEADER } from './sync/protocol'
import { sawRefusal, sawServer } from './sync/version'

export function sendWithProgress(url: string, { method = 'POST', body, signal, onProgress }: { method?: string; body?: XMLHttpRequestBodyInit; signal?: AbortSignal; onProgress: (sent: number, total: number) => void }): Promise<Response> {
  return new Promise((resolve, reject) => {
    const stopped = () => new DOMException('The upload was cancelled', 'AbortError')
    if (signal?.aborted) return reject(stopped())
    const x = new XMLHttpRequest()
    x.open(method, url)
    x.setRequestHeader(CLIENT_HEADER, clientHeader())
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded, e.total) }
    x.onload = () => {
      reportServer({ status: x.status })
      sawServer(parseServer(x.getResponseHeader(SERVER_HEADER)))
      const headers = new Headers()
      for (const name of ['content-type', 'retry-after']) { const value = x.getResponseHeader(name); if (value) headers.set(name, value) }
      const answer = new Response(x.status === 204 || x.status === 304 ? null : x.responseText, { status: x.status, headers })
      if (x.status === 426) answer.clone().json().then(sawRefusal).catch(() => {})
      resolve(answer)
    }
    x.onerror = () => { reportServer({ failed: true }); reject(new TypeError('Failed to fetch')) }
    x.onabort = () => reject(stopped())
    signal?.addEventListener('abort', () => x.abort(), { once: true })
    x.send(body)
  })
}

export interface Upload {
  id: number
  personId: string
  /** Which of how many, from 1. */
  index: number
  count: number
  /** The bytes of this file sent so far, of how many. */
  sent: number
  total: number
  /** An object URL of the file, for its picture in the row. */
  preview: string
  cancel: () => void
}

let next = 0
let list: Upload[] = []
/** Galleries on screen, by person: their own row shows the upload, so no notice is needed for it. */
const shown = new Map<string, number>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
let hidden: Upload[] = []
const sort = () => { hidden = list.filter((u) => !shown.get(u.personId)); tell() }

export const uploads = () => list
/** Those no gallery on screen is showing. */
export const unseenUploads = () => hidden
export const subscribeUploads = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

/** A gallery of `personId` is on screen until the returned function is called. */
export function watchUploads(personId: string) {
  shown.set(personId, (shown.get(personId) ?? 0) + 1)
  sort()
  return () => { shown.set(personId, (shown.get(personId) ?? 1) - 1); sort() }
}

export function startUpload(entry: Omit<Upload, 'id' | 'sent'>) {
  const id = ++next
  list = [...list, { ...entry, id, sent: 0 }]
  sort()
  return {
    progress: (sent: number, total: number) => { list = list.map((u) => (u.id === id ? { ...u, sent, total } : u)); sort() },
    end: () => { list = list.filter((u) => u.id !== id); sort() },
  }
}

export const percent = (u: Pick<Upload, 'sent' | 'total'>) => (u.total ? Math.min(100, Math.floor((u.sent / u.total) * 100)) : 0)
