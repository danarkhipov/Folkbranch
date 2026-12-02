import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/** Publish a fully written secret once, even when multiple server processes start together. */
export function readOrCreateSecret(file: string, make: () => string): string {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = path.join(/*turbopackIgnore: true*/ path.dirname(file), `.${path.basename(file)}.${randomBytes(16).toString('hex')}`)
  try {
    fs.writeFileSync(temp, make(), { mode: 0o600, flag: 'wx' })
    try {
      fs.linkSync(temp, file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  } finally {
    fs.rmSync(temp, { force: true })
  }
  return fs.readFileSync(file, 'utf8')
}
