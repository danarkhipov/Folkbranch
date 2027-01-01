// What the app keeps to work: history, drafts, data steps, sync receipts and the shared editing state.
import { blob, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const history = sqliteTable('history', {
  id: text('id').primaryKey(),
  at: integer('at').notNull(),
  userId: text('user_id').notNull().default(''),
  actorName: text('actor_name').notNull().default(''),
  summary: text('summary').notNull(),
  personIds: text('person_ids').notNull().default('[]'),
  changes: text('changes').notNull().default('[]'),
  key: text('key'),
  undoOf: text('undo_of'),
  undoneAt: integer('undone_at'),
  tokenId: text('token_id'),
}, (t) => [index('history_at').on(t.at)])

// One open draft per author collects its operations until a person accepts or rejects it. The author is an API token
// or a reader suggesting a correction.
export const proposals = sqliteTable('proposals', {
  id: text('id').primaryKey(),
  authorId: text('author_id').notNull(),
  authorKind: text('author_kind').notNull().default('token'),
  authorName: text('author_name').notNull(),
  status: text('status').notNull().default('pending'),
  ops: text('ops').notNull().default('[]'),
  idMap: text('id_map').notNull().default('{}'),
  error: text('error'),
  createdAt: integer('created_at').notNull(),
  resolvedAt: integer('resolved_at'),
  resolvedBy: text('resolved_by'),
  historyId: text('history_id'),
}, (t) => [index('proposals_status').on(t.status)])

// Changes to what stored values mean (not to the tables): one row per data migration that has run, with a short summary.
// The schema migrations record themselves in __drizzle_migrations; this is the same record for lib/db/data-migrations.ts.
export const dataMigrations = sqliteTable('data_migrations', {
  id: text('id').primaryKey(),
  appliedAt: integer('applied_at').notNull(),
  summary: text('summary').notNull().default('{}'),
})

// The sync engine (lib/sync-server): each change a page of the app sent that was applied, so a change sent twice (an answer lost
// on the way, a tab that came back online) is answered from here instead of being made again. Not data about the family: not
// in history; old rows are cleared after 30 days (tidyDatabase).
export const syncReceipts = sqliteTable('sync_receipts', {
  // The id the page gave the change.
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  at: integer('at').notNull(),
  // The answer, as JSON, once known (a stop between the change and this leaves it null: the change is still known as made).
  result: text('result'),
  // A record the change made under a name the page chose (tmp_...), and the id it got.
  tempId: text('temp_id'),
  realId: text('real_id'),
}, (t) => [index('sync_receipts_at').on(t.at), index('sync_receipts_temp').on(t.userId, t.tempId)])

// The shared editing state (Yjs) of a page's text. Derived from `pages.content`, which stays the page: every version and every
// copy reads the JSON there. A missing or broken row is made again from it. `epoch` changes when the state is made anew, so
// a browser holding an older state knows it cannot be merged into this one.
export const pageYdocs = sqliteTable('page_ydocs', {
  pageId: text('page_id').primaryKey(),
  epoch: text('epoch').notNull(),
  state: blob('state', { mode: 'buffer' }).notNull(),
  // A fingerprint of the `pages.content` this state was last written to (or made from): a write by any other way shows as a difference.
  jsonHash: text('json_hash').notNull(),
  updatedAt: integer('updated_at').notNull().default(0),
})

// Edits to a page's shared state accepted since it was last written to `page_ydocs` and the page: kept on disk before the editor
// is told they are saved, merged into the state and cleared in the same transaction that writes the page's text.
export const pageYupdates = sqliteTable('page_yupdates', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  pageId: text('page_id').notNull(),
  epoch: text('epoch').notNull(),
  update: blob('update', { mode: 'buffer' }).notNull(),
  userId: text('user_id').notNull(),
  at: integer('at').notNull(),
}, (t) => [index('page_yupdates_page').on(t.pageId, t.id)])
