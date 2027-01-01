export interface Mutation {
  /** The idempotency key: unique per change, kept by the server's receipt. */
  id: string
  entity: string
  op: string
  /** The record this change is about (`person:<id>`): later changes to it wait behind one that is held. */
  key: string
  payload: Record<string, unknown>
  user: string
  at: number
  /** A record this change makes under a name the page chose (`tmp_...`); later changes may use that name. */
  tempId?: string
  /** The outbox schema it was written in (lib/sync/outbox-schema.ts); none for the first sync engine's records. */
  schema?: number
  /** Until this moment the screen that made the change waits for its answer: a refusal before then is shown there and not held. */
  interactiveUntil?: number
  /** Set while the change waits for the person: why it was refused or what it conflicts with. */
  held?: { kind: 'rejected' | 'conflict'; status?: number; reason: string; delete?: boolean; deleted?: { historyId: string; by: string } }
}
