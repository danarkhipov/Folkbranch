/**
 * The one retry policy of everything that saves: the page text queue (lib/save-queue.ts), the outbox of card and chart changes
 * (lib/sync/engine.ts) and the shared page editing channel (lib/sync/doc-provider.ts).
 *
 * A failure that may pass (no network, a timeout, a 5xx, 408, 425, 429) is tried again after 1, 2, 4, 8, 15 seconds, then every
 * 30, each pause multiplied by a random 0.8 to 1.2 so that pages coming back together do not all ask at once. A `Retry-After`
 * longer than that is honoured, up to five minutes. One that will not pass is not retried by itself.
 */
export const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000]
export const STEADY_MS = 30000
export const RETRY_AFTER_CAP_MS = 5 * 60 * 1000

export interface SaveFailure { status?: number; retryAfter?: number }

export type FailureKind = 'transient' | 'auth' | 'conflict' | 'rejected' | 'upgrade'

/** What a failed request means: try again later, ask the person to sign in, a conflict to settle, or a refusal. */
export function classify(e: unknown): FailureKind {
  const status = (e as SaveFailure | undefined)?.status
  if (!status) return 'transient'
  if (status === 401) return 'auth'
  // This page and the server are of versions that may not write to each other (docs/UPDATE-SAFETY.md): kept, not retried blindly.
  if (status === 426) return 'upgrade'
  if (status === 409) return 'conflict'
  if (status === 408 || status === 425 || status === 429 || status >= 500) return 'transient'
  return 'rejected'
}

/** The pause before try number `attempt + 1`, after `attempt` failures (1-based), in ms. */
export function retryDelay(attempt: number, opts: { retryAfter?: number; random?: () => number; backoff?: number[]; steady?: number } = {}) {
  const backoff = opts.backoff ?? BACKOFF_MS
  const base = attempt <= backoff.length ? backoff[Math.max(0, attempt - 1)] : (opts.steady ?? STEADY_MS)
  const asked = Math.min((opts.retryAfter ?? 0) * 1000, RETRY_AFTER_CAP_MS)
  return Math.max(Math.round(base * (0.8 + 0.4 * (opts.random ?? Math.random)())), asked)
}

/** Whether the planned quick tries are used up (the person is then told, and offered a way out; the tries go on). */
export const stalled = (attempt: number, backoff = BACKOFF_MS) => attempt > backoff.length

/** `Retry-After` as seconds: a number of seconds, or a date. */
export function retryAfterSeconds(value: string | null): number | undefined {
  if (!value) return undefined
  const n = Number(value)
  if (Number.isFinite(n)) return Math.max(0, n)
  const at = Date.parse(value)
  return Number.isNaN(at) ? undefined : Math.max(0, Math.ceil((at - Date.now()) / 1000))
}
