// Who may come in: accounts and sign-ins, settings, invitations, keys and links.
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' })

// Better Auth tables
export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  role: text('role').notNull().default('reader'),
  personId: text('person_id'),
})

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: ts('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
})

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: ts('access_token_expires_at'),
  refreshTokenExpiresAt: ts('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: ts('created_at').notNull(),
  updatedAt: ts('updated_at').notNull(),
})

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: ts('created_at'),
  updatedAt: ts('updated_at'),
})

// Application tables
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

export const invites = sqliteTable('invites', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  personId: text('person_id'),
  // Set when the link signs an existing user back in instead of creating one.
  userId: text('user_id'),
  createdBy: text('created_by').notNull(),
  createdAt: ts('created_at').notNull(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
})

export const apiTokens = sqliteTable('api_tokens', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  // 'reader' sees what a reader sees; 'editor' can propose or make changes.
  role: text('role').notNull(),
  // Writes wait in the review queue unless the owner turned this off.
  review: integer('review', { mode: 'boolean' }).notNull().default(true),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
  revokedAt: integer('revoked_at'),
  // A token for one job can end by itself. Null means it lasts until revoked.
  expiresAt: integer('expires_at'),
})

// A link to look at the family without an account. Sees what a reader sees, and with a view, only the people in it.
export const shareLinks = sqliteTable('share_links', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  name: text('name').notNull(),
  viewId: text('view_id'),
  passwordHash: text('password_hash'),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  // Null means it lasts until closed.
  expiresAt: integer('expires_at'),
  revokedAt: integer('revoked_at'),
  opens: integer('opens').notNull().default(0),
})

// A link that asks one person to tell about someone: no account, no looking at the archive, only recording.
export const storyRequests = sqliteTable('story_requests', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  personId: text('person_id').notNull(),
  tellerName: text('teller_name').notNull().default(''),
  question: text('question').notNull().default(''),
  createdBy: text('created_by').notNull(),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at'),
  revokedAt: integer('revoked_at'),
  received: integer('received').notNull().default(0),
})

// The assistant's conversations (lib/ops/chats.ts). Each belongs to one account: nobody else is answered with it, and it
// goes with the account.
export const assistantChats = sqliteTable('assistant_chats', {
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  id: text('id').notNull(),
  title: text('title').notNull().default(''),
  /** The messages as the screen holds them (the AI SDK's UIMessage), in JSON. */
  messages: text('messages').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })])
