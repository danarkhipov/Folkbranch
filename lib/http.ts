// What the browser does with a failed answer from the server, and its health check, written once.
import { retryAfterSeconds } from './sync/retry'

/** An error that remembers the answer's status and, when the server asked for a wait, how many seconds. */
export type HttpError = Error & { status: number; retryAfter?: number }

/** The server's own words for what went wrong (`{ error }`), or the status text when it sent none. */
export async function errorMessage(res: Response): Promise<string> {
  return (await res.json().catch(() => null))?.error ?? res.statusText
}

/** The error for a failed response. A body already read can be passed so it is not read twice. */
export async function errorOf(res: Response, body?: { error?: string } | null): Promise<HttpError> {
  const message = body === undefined ? await errorMessage(res) : body?.error ?? res.statusText
  return Object.assign(new Error(message), { status: res.status, retryAfter: retryAfterSeconds(res.headers.get('retry-after')) })
}

/** Whether the server answers: `/api/health`, never from the cache. */
export const serverUp = (): Promise<boolean> => fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(10_000) }).then((r) => r.ok).catch(() => false)
