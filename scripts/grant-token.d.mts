/** What is used of better-sqlite3 here, so the app's client and the browser demo's fit too. */
interface Db {
  prepare(sql: string): { run(...args: unknown[]): { changes: number | bigint }; all(...args: unknown[]): unknown[] }
}

export const DEFAULT_TOKEN_DAYS: number
export function tokenHash(token: string): string
export function grantToken(db: Db, input: { name: string; role: 'reader' | 'editor'; review?: boolean; expiresInDays?: number | null; createdBy: string }, now?: number): { id: string; token: string; expiresAt: number | null }
export function endTokens(db: Db, ids: string[], by: string, now?: number): { ended: number; files: string[] }
