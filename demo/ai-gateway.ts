// Server-only foundation for a future, explicitly enabled demo AI gateway. It has no provider adapter and is not wired
// into an app route. The shared ledger path must point to one pre-provisioned SQLite file for one deployment. A
// replica-local volume is not a shared budget and does not provide a cross-replica spend limit.
import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import Database from 'better-sqlite3'
import { z } from 'zod'

if (typeof window !== 'undefined') throw new Error('The demo AI gateway is server-only')

/** SQLite application_id reserved for the dedicated demo AI budget ledger. The archive DB must never use this ID. */
export const DEMO_AI_LEDGER_APPLICATION_ID = 0x46424149 // "FBAI"
export const DEMO_AI_LEDGER_SCHEMA_VERSION = 1
export const DEMO_AI_LEDGER_SCHEMA_SQL = "CREATE TABLE demo_ai_budget (id TEXT PRIMARY KEY NOT NULL CHECK (id = 'public-demo'), remaining INTEGER NOT NULL CHECK (typeof(remaining) = 'integer' AND remaining >= 0 AND remaining <= 9007199254740991)) STRICT"
/** Every accepted request spends this positive ledger unit before model execution. It is never refunded. */
export const DEMO_AI_REQUEST_COST = 1
export const DEMO_AI_TEXT_LIMIT = 2_000
export const DEMO_AI_GRANT_TIMEOUT_MS = 2_000
export const DEMO_AI_MODEL_TIMEOUT_MS = 30_000
const MAX_LEDGER_REMAINING = Number.MAX_SAFE_INTEGER

const requestSchema = z.object({
  text: z.string().trim().min(1).max(DEMO_AI_TEXT_LIMIT),
  consent: z.literal(true),
  visitorGrant: z.string().min(1).max(512),
}).strict()

const answerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1).max(2_400) }).strict(),
  z.object({ type: z.literal('create_person'), firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80) }).strict(),
])

export type DemoAiAnswer = z.infer<typeof answerSchema>

export class DemoAiGatewayError extends Error {
  readonly code: 'disabled' | 'misconfigured' | 'invalid_request' | 'grant_denied' | 'budget_unavailable' | 'budget_exhausted' | 'model_failed' | 'invalid_model_output' | 'cancelled'

  constructor(code: DemoAiGatewayError['code']) {
    super(code)
    this.name = 'DemoAiGatewayError'
    this.code = code
  }
}

export interface DemoAiGatewayOptions {
  /** Must be explicitly true; the default remains off even if a path and dependencies are supplied. */
  enabled?: boolean
  /** A pre-existing, separately provisioned SQLite ledger. Missing paths are refused, never created. */
  budgetDbPath?: string
  /** Trusted server-side validation of the current visitor's grant; no browser-provided claims are trusted directly. */
  verifyVisitorGrant?: (grant: string, options: { signal: AbortSignal }) => unknown | Promise<unknown>
  /** Injected future model boundary. Receives only bounded text and a cooperative cancellation signal. */
  model?: { complete?: (text: string, options: { signal: AbortSignal }) => Promise<unknown> }
  /** Request cancellation is internal server context, never supplied as a body field. */
  signal?: AbortSignal
  /** Trusted server configuration; values are capped at the fixed safe defaults. */
  grantTimeoutMs?: number
  modelTimeoutMs?: number
}

const normalizeSql = (sql: string) => sql.toLowerCase().replace(/\s+/g, '')
const FILE_JOURNAL_MODES = new Set(['delete', 'truncate', 'persist', 'wal'])

function checkJournalMode(db: Database.Database) {
  const mode = String(db.pragma('journal_mode', { simple: true })).toLowerCase()
  if (!FILE_JOURNAL_MODES.has(mode)) throw new DemoAiGatewayError('budget_unavailable')
}

function setFullSynchronous(db: Database.Database) {
  db.pragma('synchronous = FULL')
  if (db.pragma('synchronous', { simple: true }) !== 2) throw new DemoAiGatewayError('budget_unavailable')
  checkJournalMode(db)
}

function checkLedgerSchema(db: Database.Database) {
  if (db.pragma('application_id', { simple: true }) !== DEMO_AI_LEDGER_APPLICATION_ID || db.pragma('user_version', { simple: true }) !== DEMO_AI_LEDGER_SCHEMA_VERSION) {
    throw new DemoAiGatewayError('budget_unavailable')
  }
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' LIMIT 1").get()) throw new DemoAiGatewayError('budget_unavailable')
  const objects = db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT GLOB 'sqlite_*' ORDER BY type, name").all() as { type: string; name: string; sql: string | null }[]
  if (objects.length !== 1 || objects[0].type !== 'table' || objects[0].name !== 'demo_ai_budget' || !objects[0].sql || normalizeSql(objects[0].sql) !== normalizeSql(DEMO_AI_LEDGER_SCHEMA_SQL)) {
    throw new DemoAiGatewayError('budget_unavailable')
  }
}

function spendOne(pathname: string | undefined) {
  if (!pathname) throw new DemoAiGatewayError('budget_unavailable')
  let db: Database.Database | undefined
  try {
    const file = fs.realpathSync(path.resolve(pathname))
    const archive = path.resolve(process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || './data', 'family.db')
    let archiveReal = archive
    try { archiveReal = fs.realpathSync(archive) } catch { /* lexical comparison still protects the default path */ }
    if (file === archiveReal || file === archive) throw new DemoAiGatewayError('budget_unavailable')

    db = new Database(file, { fileMustExist: true, timeout: 500 })
    setFullSynchronous(db)
    // Lock writers before checking anything so schema and budget cannot change between validation and commit.
    // A failed check throws inside the transaction and rolls back every write.
    db.transaction(() => {
      checkJournalMode(db!)
      checkLedgerSchema(db!)
      const rows = db!.prepare("SELECT id, remaining, typeof(remaining) AS storageType FROM demo_ai_budget").all() as { id: string; remaining: number; storageType: string }[]
      if (rows.length !== 1 || rows[0].id !== 'public-demo' || rows[0].storageType !== 'integer' || !Number.isSafeInteger(rows[0].remaining) || rows[0].remaining < 0 || rows[0].remaining > MAX_LEDGER_REMAINING) {
        throw new DemoAiGatewayError('budget_unavailable')
      }
      const previous = rows[0].remaining
      if (previous < DEMO_AI_REQUEST_COST) throw new DemoAiGatewayError('budget_exhausted')

      const result = db!.prepare("UPDATE demo_ai_budget SET remaining = remaining - ? WHERE id = 'public-demo' AND typeof(remaining) = 'integer' AND remaining = ?").run(DEMO_AI_REQUEST_COST, previous)
      if (result.changes !== 1) throw new DemoAiGatewayError('budget_unavailable')
      const after = db!.prepare("SELECT id, remaining, typeof(remaining) AS storageType FROM demo_ai_budget").all() as { id: string; remaining: number; storageType: string }[]
      if (after.length !== 1 || after[0].id !== 'public-demo' || after[0].storageType !== 'integer' || !Number.isSafeInteger(after[0].remaining) || after[0].remaining !== previous - DEMO_AI_REQUEST_COST) {
        throw new DemoAiGatewayError('budget_unavailable')
      }
    }).immediate()
  } catch (error) {
    if (error instanceof DemoAiGatewayError) throw error
    throw new DemoAiGatewayError('budget_unavailable')
  } finally {
    try { db?.close() } catch { throw new DemoAiGatewayError('budget_unavailable') }
  }
}

function timeout(value: number | undefined, maximum: number) {
  return Number.isSafeInteger(value) && value! > 0 ? Math.min(value!, maximum) : maximum
}

/** Race a trusted cancellable operation against a hard wall-clock bound. Abort is cooperative for the operation. */
function withAbortTimeout<T>(work: (signal: AbortSignal) => T | Promise<T>, ms: number, parent?: AbortSignal): Promise<T> {
  const controller = new AbortController()
  const deadline = performance.now() + ms
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const abortForTimeout = () => {
      controller.abort(new Error('timed out'))
      finish(new Error('timed out'))
    }
    const abortFromParent = () => {
      controller.abort(parent?.reason)
      finish(new Error('aborted'))
    }
    const timer = setTimeout(abortForTimeout, ms)
    function finish(error: unknown, value?: T) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      parent?.removeEventListener('abort', abortFromParent)
      if (error !== null) reject(error ?? new Error('operation failed'))
      else resolve(value as T)
    }
    function complete(error: unknown, value?: T) {
      // Timers cannot run while synchronous work blocks the event loop. Reject late results by monotonic time instead.
      if (performance.now() >= deadline) abortForTimeout()
      else finish(error, value)
    }
    if (parent?.aborted) {
      abortFromParent()
      return
    }
    parent?.addEventListener('abort', abortFromParent, { once: true })
    Promise.resolve().then(() => {
      // Cancellation/timeout may settle the promise after scheduling but before this microtask starts.
      if (settled) return
      if (parent?.aborted) {
        abortFromParent()
        return
      }
      if (performance.now() >= deadline) {
        abortForTimeout()
        return
      }
      let result: T | Promise<T>
      try { result = work(controller.signal) }
      catch (error) { complete(error); return }
      Promise.resolve(result).then((value) => complete(null, value), (error) => complete(error))
    })
  })
}

/**
 * Validates consent and grant, atomically commits a fixed ledger debit, then calls an injected model. This is only a
 * foundation: no route, provider, credential, database provisioning, or automatic application of proposals exists.
 * The input is already parsed; a future HTTP adapter must cap raw body bytes before JSON parsing.
 */
export async function runDemoAiGateway(input: unknown, options: DemoAiGatewayOptions): Promise<DemoAiAnswer> {
  if (options.enabled !== true) throw new DemoAiGatewayError('disabled')
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) throw new DemoAiGatewayError('invalid_request')
  if (typeof options.verifyVisitorGrant !== 'function' || typeof options.model?.complete !== 'function') throw new DemoAiGatewayError('misconfigured')
  if (options.signal?.aborted) throw new DemoAiGatewayError('cancelled')

  let grant: unknown
  try {
    grant = await withAbortTimeout((signal) => options.verifyVisitorGrant!(parsed.data.visitorGrant, { signal }), timeout(options.grantTimeoutMs, DEMO_AI_GRANT_TIMEOUT_MS), options.signal)
  } catch {
    if (options.signal?.aborted) throw new DemoAiGatewayError('cancelled')
    throw new DemoAiGatewayError('grant_denied')
  }
  if (grant !== true) throw new DemoAiGatewayError('grant_denied')

  // Keep the single cancellation check immediately before the irreversible debit.
  if (options.signal?.aborted) throw new DemoAiGatewayError('cancelled')
  spendOne(options.budgetDbPath)

  let raw: unknown
  try {
    raw = await withAbortTimeout((signal) => options.model!.complete!(parsed.data.text, { signal }), timeout(options.modelTimeoutMs, DEMO_AI_MODEL_TIMEOUT_MS), options.signal)
  } catch { throw new DemoAiGatewayError('model_failed') }
  const answer = answerSchema.safeParse(raw)
  if (!answer.success) throw new DemoAiGatewayError('invalid_model_output')
  return answer.data
}
