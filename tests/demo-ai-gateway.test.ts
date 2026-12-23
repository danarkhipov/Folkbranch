import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEMO_AI_LEDGER_APPLICATION_ID,
  DEMO_AI_LEDGER_SCHEMA_SQL,
  DEMO_AI_LEDGER_SCHEMA_VERSION,
  DEMO_AI_REQUEST_COST,
  runDemoAiGateway,
} from '../demo/ai-gateway'

const request = { text: 'Find a useful next step.', consent: true, visitorGrant: 'valid-test-grant' }

describe('demo AI gateway foundation', () => {
  let dir: string
  let ledger: string
  let archive: string
  let previousDataDir: string | undefined
  let previousVolumePath: string | undefined

  function initializeLedger(remaining: number, file = ledger) {
    const db = new Database(file)
    expect(db.pragma('journal_mode', { simple: true })).toBe('delete')
    db.pragma(`application_id = ${DEMO_AI_LEDGER_APPLICATION_ID}`)
    db.pragma(`user_version = ${DEMO_AI_LEDGER_SCHEMA_VERSION}`)
    db.exec(DEMO_AI_LEDGER_SCHEMA_SQL)
    db.prepare("INSERT INTO demo_ai_budget (id, remaining) VALUES ('public-demo', ?)").run(remaining)
    db.close()
  }

  function remaining() {
    return remainingAt(ledger)
  }

  function remainingAt(file: string) {
    const db = new Database(file, { readonly: true, fileMustExist: true })
    try { return db.prepare("SELECT remaining FROM demo_ai_budget WHERE id = 'public-demo'").pluck().get() as number | undefined }
    finally { db.close() }
  }

  function options(overrides: Partial<Parameters<typeof runDemoAiGateway>[1]> = {}) {
    return {
      enabled: true,
      budgetDbPath: ledger,
      verifyVisitorGrant: vi.fn((grant: string) => grant === 'valid-test-grant'),
      model: { complete: vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' })) },
      ...overrides,
    }
  }

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folkbranch-demo-ai-'))
    ledger = path.join(dir, 'ai-budget.sqlite')
    archive = path.join(dir, 'family.db')
    previousDataDir = process.env.DATA_DIR
    previousVolumePath = process.env.RAILWAY_VOLUME_MOUNT_PATH
    process.env.DATA_DIR = dir
    delete process.env.RAILWAY_VOLUME_MOUNT_PATH
  })

  afterEach(() => {
    if (previousDataDir === undefined) delete process.env.DATA_DIR
    else process.env.DATA_DIR = previousDataDir
    if (previousVolumePath === undefined) delete process.env.RAILWAY_VOLUME_MOUNT_PATH
    else process.env.RAILWAY_VOLUME_MOUNT_PATH = previousVolumePath
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('is off by default and rejects unsupported request fields before grant, ledger, or model work', async () => {
    initializeLedger(3)
    const verifyVisitorGrant = vi.fn((grant: string) => grant === 'valid-test-grant')
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const deps = options({ enabled: undefined, verifyVisitorGrant, model: { complete } })
    await expect(runDemoAiGateway(request, deps)).rejects.toMatchObject({ code: 'disabled' })
    await expect(runDemoAiGateway({ ...request, provider: 'override' }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(runDemoAiGateway({ ...request, model: 'override' }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(runDemoAiGateway({ ...request, url: 'https://example.test' }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(runDemoAiGateway({ ...request, file: 'private.pdf' }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(runDemoAiGateway({ ...request, tools: ['anything'] }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(runDemoAiGateway({ ...request, consent: false }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(runDemoAiGateway({ ...request, text: 'x'.repeat(2_001) }, options())).rejects.toMatchObject({ code: 'invalid_request' })
    expect(verifyVisitorGrant).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(3)
  })

  it('refuses invalid grants without spending or calling the model', async () => {
    initializeLedger(3)
    for (const value of [false, 'true', 1, null]) {
      const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
      const deps = options({ verifyVisitorGrant: vi.fn(() => value), model: { complete } })
      await expect(runDemoAiGateway(request, deps)).rejects.toMatchObject({ code: 'grant_denied' })
      expect(complete).not.toHaveBeenCalled()
      expect(remaining()).toBe(3)
    }
  })

  it('checks injected dependencies before grant or debit and denies verifier errors or timeout', async () => {
    initializeLedger(3)
    const model = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const missingVerifier = options({ verifyVisitorGrant: undefined, model: { complete: model } })
    await expect(runDemoAiGateway(request, missingVerifier)).rejects.toMatchObject({ code: 'misconfigured' })
    const missingModel = options({ model: { complete: undefined } })
    await expect(runDemoAiGateway(request, missingModel)).rejects.toMatchObject({ code: 'misconfigured' })
    expect(model).not.toHaveBeenCalled()
    expect(remaining()).toBe(3)

    const throwing = options({ verifyVisitorGrant: vi.fn(() => { throw new Error('grant checker failed') }), model: { complete: model } })
    await expect(runDemoAiGateway(request, throwing)).rejects.toMatchObject({ code: 'grant_denied' })
    let verifierSignal: AbortSignal | undefined
    const never = options({
      grantTimeoutMs: 15,
      verifyVisitorGrant: vi.fn((_grant, { signal }) => { verifierSignal = signal; return new Promise(() => {}) }),
      model: { complete: model },
    })
    await expect(runDemoAiGateway(request, never)).rejects.toMatchObject({ code: 'grant_denied' })
    expect(verifierSignal?.aborted).toBe(true)
    expect(model).not.toHaveBeenCalled()
    expect(remaining()).toBe(3)
  })

  it('does not start a verifier when the request is aborted after scheduling its microtask', async () => {
    initializeLedger(2)
    const controller = new AbortController()
    const verifyVisitorGrant = vi.fn(() => true)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const running = runDemoAiGateway(request, options({ signal: controller.signal, verifyVisitorGrant, model: { complete } }))
    controller.abort(new Error('request closed'))
    await expect(running).rejects.toMatchObject({ code: 'cancelled' })
    expect(verifyVisitorGrant).not.toHaveBeenCalled()
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('rechecks cancellation after a successful grant settles but before spending', async () => {
    initializeLedger(2)
    const controller = new AbortController()
    let grantReturned = false
    const verifyVisitorGrant = vi.fn(() => { grantReturned = true; return true })
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const running = runDemoAiGateway(request, options({ signal: controller.signal, verifyVisitorGrant, model: { complete } }))
    queueMicrotask(() => queueMicrotask(() => controller.abort(new Error('request closed'))))
    await expect(running).rejects.toMatchObject({ code: 'cancelled' })
    expect(grantReturned).toBe(true)
    expect(verifyVisitorGrant).toHaveBeenCalledTimes(1)
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('rejects a synchronous verifier result that completes after the monotonic deadline', async () => {
    initializeLedger(2)
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const verifyVisitorGrant = vi.fn(() => {
      // Synchronous work cannot be interrupted by an event-loop timer; its late result must still be rejected.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 35)
      return true
    })
    await expect(runDemoAiGateway(request, options({ grantTimeoutMs: 5, verifyVisitorGrant, model: { complete } }))).rejects.toMatchObject({ code: 'grant_denied' })
    expect(verifyVisitorGrant).toHaveBeenCalledTimes(1)
    expect(complete).not.toHaveBeenCalled()
    expect(remaining()).toBe(2)
  })

  it('fails closed for a missing file, the archive database, an unmarked file, a missing row, and exhausted budget', async () => {
    const missingComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const missing = options({ budgetDbPath: path.join(dir, 'missing.sqlite'), model: { complete: missingComplete } })
    await expect(runDemoAiGateway(request, missing)).rejects.toMatchObject({ code: 'budget_unavailable' })
    expect(fs.existsSync(missing.budgetDbPath!)).toBe(false)
    expect(missingComplete).not.toHaveBeenCalled()

    initializeLedger(3)
    const archiveDb = new Database(archive)
    archiveDb.close()
    const archiveComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const archivePath = options({ budgetDbPath: archive, model: { complete: archiveComplete } })
    await expect(runDemoAiGateway(request, archivePath)).rejects.toMatchObject({ code: 'budget_unavailable' })
    expect(fs.existsSync(archive)).toBe(true)
    expect(archiveComplete).not.toHaveBeenCalled()

    const wrong = path.join(dir, 'wrong.sqlite')
    const wrongDb = new Database(wrong)
    wrongDb.exec("CREATE TABLE demo_ai_budget (id TEXT PRIMARY KEY, remaining INTEGER NOT NULL); INSERT INTO demo_ai_budget VALUES ('public-demo', 3)")
    wrongDb.close()
    const wrongComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const unmarked = options({ budgetDbPath: wrong, model: { complete: wrongComplete } })
    await expect(runDemoAiGateway(request, unmarked)).rejects.toMatchObject({ code: 'budget_unavailable' })
    expect(wrongComplete).not.toHaveBeenCalled()
    const checkWrong = new Database(wrong, { readonly: true })
    expect(checkWrong.prepare('SELECT remaining FROM demo_ai_budget').pluck().get()).toBe(3)
    checkWrong.close()

    const empty = path.join(dir, 'empty.sqlite')
    initializeLedger(1, empty)
    const emptyDb = new Database(empty)
    emptyDb.prepare("DELETE FROM demo_ai_budget WHERE id = 'public-demo'").run()
    emptyDb.close()
    const noRowComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    const noRow = options({ budgetDbPath: empty, model: { complete: noRowComplete } })
    await expect(runDemoAiGateway(request, noRow)).rejects.toMatchObject({ code: 'budget_unavailable' })
    expect(noRowComplete).not.toHaveBeenCalled()

    const exhausted = path.join(dir, 'exhausted.sqlite')
    initializeLedger(0, exhausted)
    const exhaustedComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    await expect(runDemoAiGateway(request, options({ budgetDbPath: exhausted, model: { complete: exhaustedComplete } }))).rejects.toMatchObject({ code: 'budget_exhausted' })
    expect(exhaustedComplete).not.toHaveBeenCalled()
  })

  it('rejects REAL balances, non-exact schemas, and trigger-bearing ledgers without calling the model or changing balances', async () => {
    const realFile = path.join(dir, 'real.sqlite')
    const realDb = new Database(realFile)
    realDb.pragma(`application_id = ${DEMO_AI_LEDGER_APPLICATION_ID}`)
    realDb.pragma(`user_version = ${DEMO_AI_LEDGER_SCHEMA_VERSION}`)
    realDb.exec('CREATE TABLE demo_ai_budget (id TEXT PRIMARY KEY, remaining REAL NOT NULL); INSERT INTO demo_ai_budget VALUES (\'public-demo\', 1e300)')
    realDb.close()
    const realComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    await expect(runDemoAiGateway(request, options({ budgetDbPath: realFile, model: { complete: realComplete } }))).rejects.toMatchObject({ code: 'budget_unavailable' })
    const realCheck = new Database(realFile, { readonly: true })
    expect(realCheck.prepare('SELECT remaining, typeof(remaining) AS kind FROM demo_ai_budget').get()).toEqual({ remaining: 1e300, kind: 'real' })
    realCheck.close()
    expect(realComplete).not.toHaveBeenCalled()

    const invalidFile = path.join(dir, 'invalid-schema.sqlite')
    const invalidDb = new Database(invalidFile)
    invalidDb.pragma(`application_id = ${DEMO_AI_LEDGER_APPLICATION_ID}`)
    invalidDb.pragma(`user_version = ${DEMO_AI_LEDGER_SCHEMA_VERSION}`)
    invalidDb.exec("CREATE TABLE demo_ai_budget (id TEXT, remaining INTEGER); INSERT INTO demo_ai_budget VALUES ('public-demo', 3), ('extra', 7)")
    invalidDb.close()
    const invalidComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    await expect(runDemoAiGateway(request, options({ budgetDbPath: invalidFile, model: { complete: invalidComplete } }))).rejects.toMatchObject({ code: 'budget_unavailable' })
    const invalidCheck = new Database(invalidFile, { readonly: true })
    expect(invalidCheck.prepare('SELECT id, remaining FROM demo_ai_budget ORDER BY id').all()).toEqual([{ id: 'extra', remaining: 7 }, { id: 'public-demo', remaining: 3 }])
    invalidCheck.close()
    expect(invalidComplete).not.toHaveBeenCalled()

    initializeLedger(3)
    const triggerDb = new Database(ledger)
    triggerDb.exec("CREATE TRIGGER restore_budget AFTER UPDATE ON demo_ai_budget BEGIN UPDATE demo_ai_budget SET remaining = OLD.remaining WHERE id = NEW.id; END")
    triggerDb.close()
    const triggerComplete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    await expect(runDemoAiGateway(request, options({ model: { complete: triggerComplete } }))).rejects.toMatchObject({ code: 'budget_unavailable' })
    expect(remaining()).toBe(3)
    expect(triggerComplete).not.toHaveBeenCalled()
  })

  it('rejects unexpected names beginning with sqlite plus a non-underscore character', async () => {
    initializeLedger(3)
    const db = new Database(ledger)
    db.exec('CREATE TABLE sqliteXextra (value INTEGER)')
    db.close()
    const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
    await expect(runDemoAiGateway(request, options({ model: { complete } }))).rejects.toMatchObject({ code: 'budget_unavailable' })
    const check = new Database(ledger, { readonly: true })
    expect(check.prepare("SELECT remaining FROM demo_ai_budget WHERE id = 'public-demo'").pluck().get()).toBe(3)
    expect(check.prepare("SELECT name FROM sqlite_master WHERE name = 'sqliteXextra'").pluck().get()).toBe('sqliteXextra')
    check.close()
    expect(complete).not.toHaveBeenCalled()
  })

  it('fails closed on a held SQLite write lock without spending or calling the model', async () => {
    initializeLedger(1)
    const blocker = new Database(ledger)
    blocker.exec('BEGIN IMMEDIATE')
    try {
      const complete = vi.fn(async () => ({ type: 'text', text: 'A bounded answer.' }))
      await expect(runDemoAiGateway(request, options({ model: { complete } }))).rejects.toMatchObject({ code: 'budget_unavailable' })
      expect(blocker.prepare("SELECT remaining FROM demo_ai_budget WHERE id = 'public-demo'").pluck().get()).toBe(1)
      expect(complete).not.toHaveBeenCalled()
    } finally {
      blocker.exec('ROLLBACK')
      blocker.close()
    }
    expect(remaining()).toBe(1)
  })

  it('times out and aborts a model after the committed debit without refunding it', async () => {
    initializeLedger(2)
    let modelSignal: AbortSignal | undefined
    const complete = vi.fn((_text: string, { signal }: { signal: AbortSignal }) => {
      modelSignal = signal
      return new Promise<never>(() => {})
    })
    await expect(runDemoAiGateway(request, options({ modelTimeoutMs: 15, model: { complete } }))).rejects.toMatchObject({ code: 'model_failed' })
    expect(complete).toHaveBeenCalledTimes(1)
    expect(modelSignal?.aborted).toBe(true)
    expect(remaining()).toBe(1)
  })

  it('propagates request abort after debit and keeps the spent unit', async () => {
    initializeLedger(2)
    const controller = new AbortController()
    let modelSignal: AbortSignal | undefined
    const complete = vi.fn((_text: string, { signal }: { signal: AbortSignal }) => new Promise<never>((_resolve, reject) => {
      modelSignal = signal
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    const running = runDemoAiGateway(request, options({ signal: controller.signal, model: { complete } }))
    await vi.waitFor(() => expect(complete).toHaveBeenCalledTimes(1))
    controller.abort(new Error('request closed'))
    await expect(running).rejects.toMatchObject({ code: 'model_failed' })
    expect(modelSignal?.aborted).toBe(true)
    expect(remaining()).toBe(1)
  })

  it('atomically allows only one of two synchronized processes to spend the last unit', async () => {
    initializeLedger(DEMO_AI_REQUEST_COST)
    const moduleUrl = pathToFileURL(path.join(process.cwd(), 'demo/ai-gateway.ts')).href
    const source = `
      const { runDemoAiGateway } = await import(${JSON.stringify(moduleUrl)});
      process.stdin.resume();
      process.stdout.write('READY\\n');
      await new Promise(resolve => process.stdin.once('data', resolve));
      try {
        await runDemoAiGateway({ text: 'parallel test', consent: true, visitorGrant: 'test-grant' }, {
          enabled: true,
          budgetDbPath: process.env.TEST_GATEWAY_LEDGER,
          verifyVisitorGrant: grant => grant === 'test-grant',
          model: { complete: async () => { process.stdout.write('MODEL_CALL\\n'); return { type: 'text', text: 'ok' }; } },
        });
        process.stdout.write('RESULT:ok\\n');
      } catch (error) { process.stdout.write('RESULT:' + error.code + '\\n'); }
    `
    let readyCount = 0
    let rejectReady: (error: Error) => void = () => {}
    let resolveReady: () => void = () => {}
    const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject })
    const runs = [0, 1].map(() => {
      const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './scripts/ts-register.mjs', '--input-type=module', '-e', source], {
        cwd: process.cwd(),
        env: { ...process.env, TEST_GATEWAY_LEDGER: ledger },
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      let didSignalReady = false
      const done = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
        child.stdout.on('data', (chunk: Buffer) => {
          stdout += chunk.toString()
          if (!didSignalReady && stdout.includes('READY\n')) {
            didSignalReady = true
            if (++readyCount === 2) resolveReady()
          }
        })
        child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString() })
        child.on('error', reject)
        child.on('close', (code) => {
          if (!didSignalReady) rejectReady(new Error(`gateway process exited before ready: ${stderr}`))
          resolve({ code, stdout, stderr })
        })
      })
      return { child, done }
    })
    let results: Awaited<(typeof runs)[number]['done']>[]
    try {
      await ready
      for (const run of runs) run.child.stdin.end('go\n')
      results = await Promise.all(runs.map((run) => run.done))
    } finally {
      for (const run of runs) if (run.child.exitCode === null) run.child.kill()
    }
    expect(results!.map((result) => result.stdout.match(/RESULT:[^\n]+/)?.[0]).sort()).toEqual(['RESULT:budget_exhausted', 'RESULT:ok'])
    expect(results!.map((result) => result.code)).toEqual([0, 0])
    expect(results!.map((result) => (result.stdout.match(/MODEL_CALL/g) ?? []).length).reduce((a, b) => a + b, 0)).toBe(1)
    expect(remaining()).toBe(0)
  }, 20_000)

  it('keeps the debit across gateway recreation and does not resume or replenish the budget', async () => {
    initializeLedger(2)
    const beforeRestartComplete = vi.fn(async () => ({ type: 'text', text: 'first' }))
    const beforeRestart = options({ model: { complete: beforeRestartComplete } })
    await runDemoAiGateway(request, beforeRestart)
    expect(remaining()).toBe(1)
    const afterRestartComplete = vi.fn(async () => ({ type: 'text', text: 'second' }))
    const afterRestart = options({ model: { complete: afterRestartComplete } })
    await runDemoAiGateway(request, afterRestart)
    const exhaustedComplete = vi.fn(async () => ({ type: 'text', text: 'third' }))
    await expect(runDemoAiGateway(request, options({ model: { complete: exhaustedComplete } }))).rejects.toMatchObject({ code: 'budget_exhausted' })
    expect(remaining()).toBe(0)
    expect(beforeRestartComplete).toHaveBeenCalledTimes(1)
    expect(afterRestartComplete).toHaveBeenCalledTimes(1)
    expect(exhaustedComplete).not.toHaveBeenCalled()
  })

  it('does not refund on model failure or invalid output, and accepts only bounded text or a person proposal', async () => {
    initializeLedger(4)
    const failed = options({ model: { complete: vi.fn(async () => { throw new Error('provider detail') }) } })
    await expect(runDemoAiGateway(request, failed)).rejects.toMatchObject({ code: 'model_failed' })
    expect(remaining()).toBe(3)

    const invalid = options({ model: { complete: vi.fn(async () => ({ type: 'create_person', firstName: 'Ada', lastName: 'Lovelace', apply: true })) } })
    await expect(runDemoAiGateway(request, invalid)).rejects.toMatchObject({ code: 'invalid_model_output' })
    expect(remaining()).toBe(2)

    const text = options()
    await expect(runDemoAiGateway(request, text)).resolves.toEqual({ type: 'text', text: 'A bounded answer.' })
    const proposal = options({ model: { complete: vi.fn(async () => ({ type: 'create_person', firstName: 'Ada', lastName: 'Lovelace' })) } })
    await expect(runDemoAiGateway(request, proposal)).resolves.toEqual({ type: 'create_person', firstName: 'Ada', lastName: 'Lovelace' })
    expect(remaining()).toBe(0)
  })
})
