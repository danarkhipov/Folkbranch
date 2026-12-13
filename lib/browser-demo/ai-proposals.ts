import { z } from 'zod'
import { createPersonWrite } from '../ops/person-page-writes'
import { OpError, type Actor } from '../ops/core'
import { cleanText } from '../ops/clean-text'
import { getDb } from './runtime-db'

const TABLE = '__folkbranch_browser_ai_proposals_v1'
const TABLE_SQL = `CREATE TABLE ${TABLE} (
  proposal_id TEXT PRIMARY KEY NOT NULL CHECK(length(proposal_id) BETWEEN 8 AND 80),
  schema_version INTEGER NOT NULL CHECK(schema_version = 1),
  kind TEXT NOT NULL CHECK(kind = 'create_person'),
  status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'denied')),
  first_name TEXT NOT NULL CHECK(length(first_name) BETWEEN 1 AND 120),
  last_name TEXT NOT NULL CHECK(length(last_name) BETWEEN 1 AND 120),
  person_id TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  CHECK(
    (status = 'pending' AND person_id IS NULL AND decided_at IS NULL) OR
    (status = 'accepted' AND person_id IS NOT NULL AND decided_at IS NOT NULL) OR
    (status = 'denied' AND person_id IS NULL AND decided_at IS NOT NULL)
  )
) STRICT`

const proposalPayloadSchema = z.object({
  type: z.literal('create_person'),
  firstName: z.string().trim().min(1).max(120),
  lastName: z.string().trim().min(1).max(120),
}).strict()

const proposalInput = z.object({
  proposalId: z.string().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  proposal: proposalPayloadSchema,
}).strict()

const decisionInput = z.object({ proposalId: z.string().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/) }).strict()
const confirmInput = decisionInput.extend({ proposal: proposalPayloadSchema }).strict()

type ProposalRow = {
  proposal_id: string
  schema_version: number
  kind: string
  status: 'pending' | 'accepted' | 'denied'
  first_name: string
  last_name: string
  person_id: string | null
  created_at: number
  decided_at: number | null
}

type BrowserSqlite = {
  prepare(sql: string): {
    get(...params: unknown[]): unknown
    all(...params: unknown[]): unknown[]
    run(...params: unknown[]): { changes: number }
  }
}

const client = () => getDb().$client as unknown as BrowserSqlite
const normalizeSql = (sql: string) => sql.replace(/\s+/g, ' ').trim().toLowerCase()
let storeReady = false

function verifyStore() {
  const sqlite = client()
  const table = sqlite.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(TABLE) as { sql?: unknown } | undefined
  if (!table || typeof table.sql !== 'string' || normalizeSql(table.sql) !== normalizeSql(TABLE_SQL)) {
    throw new Error('Local proposal storage has an unsupported schema; this archive was left unchanged.')
  }
  const triggers = sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger'").all() as { name: string; sql: string | null }[]
  const touchingTriggers = triggers.filter((trigger) => trigger.sql?.toLowerCase().includes(TABLE))
  const indexes = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(TABLE)
  if (touchingTriggers.length || indexes.length) throw new Error('Local proposal storage has unsupported database objects; this archive was left unchanged.')
}

/** Browser-local storage only; it is intentionally outside the self-host schema/migration bundle. */
export function initializeLocalAiProposalStore() {
  if (storeReady) {
    verifyStore()
    return
  }
  const db = getDb()
  db.transaction(() => {
    const existing = client().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(TABLE)
    if (!existing) client().prepare(TABLE_SQL).run()
    verifyStore()
  })
  storeReady = true
}

function validateRow(row: ProposalRow | undefined): ProposalRow {
  if (!row) throw new OpError(404, 'proposal not found')
  const validStatus = row.status === 'pending' || row.status === 'accepted' || row.status === 'denied'
  const validDecision = row.status === 'pending'
    ? row.person_id === null && row.decided_at === null
    : row.status === 'accepted'
      ? typeof row.person_id === 'string' && Number.isSafeInteger(row.decided_at)
      : row.status === 'denied' && row.person_id === null && Number.isSafeInteger(row.decided_at)
  if (
    row.schema_version !== 1 || row.kind !== 'create_person' || !validStatus || !validDecision ||
    typeof row.proposal_id !== 'string' || typeof row.first_name !== 'string' || row.first_name.length < 1 || row.first_name.length > 120 ||
    typeof row.last_name !== 'string' || row.last_name.length < 1 || row.last_name.length > 120 || !Number.isSafeInteger(row.created_at)
  ) throw new Error('Local proposal is invalid or from an unsupported version; this archive was left unchanged.')
  const storedProposal = proposalPayloadSchema.safeParse(cleanText({ type: row.kind, firstName: row.first_name, lastName: row.last_name }))
  if (!storedProposal.success || storedProposal.data.firstName !== row.first_name || storedProposal.data.lastName !== row.last_name) {
    throw new Error('Local proposal payload is invalid or was changed; this archive was left unchanged.')
  }
  return row
}

function readProposal(proposalId: string) {
  const row = client().prepare(`SELECT proposal_id, schema_version, kind, status, first_name, last_name, person_id, created_at, decided_at FROM ${TABLE} WHERE proposal_id = ?`).get(proposalId) as ProposalRow | undefined
  return validateRow(row)
}

function asProposal(row: ProposalRow) {
  return {
    proposalId: row.proposal_id,
    proposal: { type: 'create_person' as const, firstName: row.first_name, lastName: row.last_name },
    status: row.status,
    personId: row.person_id,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  }
}

export function proposeCreatePerson(value: unknown) {
  const parsed = proposalInput.parse(cleanText(value))
  createPersonWrite.input.parse(cleanText({ person: { givenName: parsed.proposal.firstName, surname: parsed.proposal.lastName } }))
  initializeLocalAiProposalStore()
  const db = getDb()
  return db.transaction(() => {
    verifyStore()
    const old = client().prepare(`SELECT proposal_id, schema_version, kind, status, first_name, last_name, person_id, created_at, decided_at FROM ${TABLE} WHERE proposal_id = ?`).get(parsed.proposalId) as ProposalRow | undefined
    if (old) {
      validateRow(old)
      if (old.first_name !== parsed.proposal.firstName || old.last_name !== parsed.proposal.lastName) throw new OpError(409, 'proposal ID already has different contents')
      return asProposal(old)
    }
    client().prepare(`INSERT INTO ${TABLE} (proposal_id, schema_version, kind, status, first_name, last_name, person_id, created_at, decided_at) VALUES (?, 1, 'create_person', 'pending', ?, ?, NULL, ?, NULL)`).run(
      parsed.proposalId,
      parsed.proposal.firstName,
      parsed.proposal.lastName,
      Date.now(),
    )
    return asProposal(readProposal(parsed.proposalId))
  })
}

function decideProposal<T>(proposalId: string, apply: (row: ProposalRow) => T): T {
  initializeLocalAiProposalStore()
  return getDb().transaction(() => {
    verifyStore()
    return apply(readProposal(proposalId))
  })
}

export function confirmCreatePerson(actor: Actor, value: unknown) {
  const { proposalId, proposal: expectedProposal } = confirmInput.parse(cleanText(value))
  return decideProposal(proposalId, (row) => {
    if (row.first_name !== expectedProposal.firstName || row.last_name !== expectedProposal.lastName) throw new OpError(409, 'proposal contents changed; review the exact names again')
    if (row.status === 'accepted') return asProposal(row)
    if (row.status === 'denied') throw new OpError(409, 'a denied proposal cannot be confirmed')

    const input = createPersonWrite.input.parse(cleanText({ person: { givenName: expectedProposal.firstName, surname: expectedProposal.lastName } }))
    const prepared = createPersonWrite.prepare(actor, input)
    const person = createPersonWrite.apply(actor, prepared)
    const updated = client().prepare(`UPDATE ${TABLE} SET status = 'accepted', person_id = ?, decided_at = ? WHERE proposal_id = ? AND status = 'pending'`).run(person.id, Date.now(), proposalId)
    if (updated.changes !== 1) throw new OpError(409, 'proposal was already decided')
    return asProposal(readProposal(proposalId))
  })
}

export function denyCreatePerson(value: unknown) {
  const { proposalId } = decisionInput.parse(cleanText(value))
  return decideProposal(proposalId, (row) => {
    if (row.status === 'denied') return asProposal(row)
    if (row.status === 'accepted') throw new OpError(409, 'an accepted proposal cannot be denied')
    const updated = client().prepare(`UPDATE ${TABLE} SET status = 'denied', decided_at = ? WHERE proposal_id = ? AND status = 'pending'`).run(Date.now(), proposalId)
    if (updated.changes !== 1) throw new OpError(409, 'proposal was already decided')
    return asProposal(readProposal(proposalId))
  })
}
