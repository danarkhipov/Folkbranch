import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { DATA_DIR } from './db'
import { readOrCreateSecret } from './secret-file'

export function serverSecret() {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET
  // Zero-config install: the secret lives next to the data it protects.
  const file = path.join(/*turbopackIgnore: true*/ DATA_DIR, 'auth-secret')
  return readOrCreateSecret(file, () => randomBytes(32).toString('hex'))
}
