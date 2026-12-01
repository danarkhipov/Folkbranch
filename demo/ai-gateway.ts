// Server-only foundation for a future, explicitly enabled demo AI gateway. It has no provider adapter and is not wired
// into an app route. The shared ledger path must point to one pre-provisioned SQLite file for one deployment. A
// replica-local volume is not a shared budget and does not provide a cross-replica spend limit.
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { z } from 'zod'

if (typeof window !== 'undefined') throw new Error('The demo AI gateway is server-only')

/** SQLite application_id reserved for the dedicated demo AI budget ledger. The archive DB must never use this ID. */
export const DEMO_AI_LEDGER_APPLICATION_ID = 0x46424149 // "FBAI"
/** Every accepted request spends this positive ledger unit before model execution. It is never refunded. */
export const DEMO_AI_REQUEST_COST = 1
export const DEMO_AI_TEXT_LIMIT = 2_000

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
  readonly code: 'disabled' | 'invalid_request' | 'grant_denied' | 'budget_unavailable' | 'budget_exhausted' | 'model_failed' | 'invalid_model_output'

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
  verifyVisitorGrant: (grant: string) => boolean | Promise<boolean>
  /** Injected future model boundary. Receives only bounded user text; there are no provider/model/tool options. */
  model: { complete: (text: string) => Promise<unknown> }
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

    db = new Database(file, { fileMustExist: true, timeout: 5_000 })
    if (db.pragma('application_id', { simple: true }) !== DEMO_AI_LEDGER_APPLICATION_ID) throw new DemoAiGatewayError('budget_unavailable')

    // One conditional UPDATE is SQLite's atomic spend. In autocommit mode run() returns only after its commit.
    // No schema creation, budget initialization, retry, or refund occurs here.
    const result = db.prepare("UPDATE demo_ai_budget SET remaining = remaining - ? WHERE id = 'public-demo' AND remaining >= ?").run(DEMO_AI_REQUEST_COST, DEMO_AI_REQUEST_COST)
    if (result.changes !== 1) throw new DemoAiGatewayError('budget_exhausted')
  } catch (error) {
    if (error instanceof DemoAiGatewayError) throw error
    throw new DemoAiGatewayError('budget_unavailable')
  } finally {
    try { db?.close() } catch { throw new DemoAiGatewayError('budget_unavailable') }
  }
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

  let granted = false
  try { granted = await options.verifyVisitorGrant(parsed.data.visitorGrant) } catch { /* validation failures deny */ }
  if (!granted) throw new DemoAiGatewayError('grant_denied')

  spendOne(options.budgetDbPath)

  let raw: unknown
  try { raw = await options.model.complete(parsed.data.text) } catch { throw new DemoAiGatewayError('model_failed') }
  const answer = answerSchema.safeParse(raw)
  if (!answer.success) throw new DemoAiGatewayError('invalid_model_output')
  return answer.data
}
