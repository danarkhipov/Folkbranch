// A file the server makes, read as it comes so the page can say how much is in. Browser only.

export interface Fetched { blob: Blob; name: string; headers: Headers }

/** The server answered, and said no. `message` is its own reason. */
export class Refused extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status; this.name = 'Refused' }
}

export async function ask(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal, cache: 'no-store' })
  if (!r.ok) {
    const said = await r.json().then((b: { error?: unknown }) => b.error, () => undefined)
    throw new Refused(typeof said === 'string' && said ? said : `HTTP ${r.status}`, r.status)
  }
  return r
}

export const nameFrom = (disposition: string | null, fallback: string) => {
  const star = disposition?.match(/filename\*=UTF-8''([^;]+)/)
  if (star) { try { return decodeURIComponent(star[1]) } catch { /* the fallback */ } }
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? fallback
}

/**
 * `onBytes` gets what has come and, when the server said how much there will be (X-Export-Size: the file's own bytes,
 * before the line compresses them; `about` with X-Export-About), that too. Never a total the server did not give.
 */
export async function fetchFile(url: string, { signal, onBytes, fallback = 'download' }: { signal: AbortSignal; onBytes: (done: number, total: number | undefined, about: boolean) => void; fallback?: string }): Promise<Fetched> {
  const r = await ask(url, signal)
  const said = Number(r.headers.get('X-Export-Size'))
  const total = Number.isFinite(said) && said > 0 ? said : undefined
  const about = r.headers.has('X-Export-About')
  const parts: BlobPart[] = []
  let done = 0
  const reader = r.body!.getReader()
  onBytes(0, total, about)
  for (;;) {
    const { done: ended, value } = await reader.read()
    if (ended) break
    parts.push(value as BlobPart)
    done += value.byteLength
    onBytes(done, total, about)
  }
  // A line that drops can end a stream with no error: a file shorter than the server said is not the file.
  if (total && !about && done < total) throw new TypeError('incomplete')
  return { blob: new Blob(parts, { type: r.headers.get('Content-Type') ?? '' }), name: nameFrom(r.headers.get('Content-Disposition'), fallback), headers: r.headers }
}
