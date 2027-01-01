import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { DATA_DIR } from './db'
import { sameSecret } from './same-secret'
import { readOrCreateSecret } from './secret-file'

/**
 * The code that protects an empty instance, so a stranger who finds it first cannot claim it.
 * SETUP_TOKEN wins; otherwise production makes one and keeps it next to the data. Local development
 * needs none.
 */
export function setupCode(): string | null {
  if (process.env.SETUP_TOKEN) return process.env.SETUP_TOKEN
  if (process.env.NODE_ENV !== 'production') return null
  const file = path.join(/*turbopackIgnore: true*/ DATA_DIR, 'setup-code')
  return readOrCreateSecret(file, () => randomBytes(18).toString('base64url')).trim()
}

export function setupCodeMatches(given: string | undefined) {
  const expected = setupCode()
  return !expected || sameSecret(given ?? '', expected)
}
