import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { readOrCreateSecret } from '../lib/secret-file'

const exec = promisify(execFile)
const dirs: string[] = []
const directory = () => { const dir = mkdtempSync(path.join(tmpdir(), 'folkbranch-secret-')); dirs.push(dir); return dir }
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

describe('server secret file', () => {
  it('keeps an existing value exactly as written', () => {
    const file = path.join(directory(), 'secret')
    writeFileSync(file, 'existing secret\n')
    expect(readOrCreateSecret(file, () => 'replacement')).toBe('existing secret\n')
    expect(readFileSync(file, 'utf8')).toBe('existing secret\n')
  })

  it('gives concurrent processes the same complete secret', async () => {
    const dir = directory()
    const file = path.join(dir, 'secret')
    const moduleUrl = new URL('../lib/secret-file.ts', import.meta.url).href
    const program = 'const { readOrCreateSecret } = await import(process.argv[1]); console.log(readOrCreateSecret(process.argv[2], () => process.argv[3]))'
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
      exec(process.execPath, ['--input-type=module', '-e', program, moduleUrl, file, `candidate-${i}`])))
    const stored = readFileSync(file, 'utf8')
    expect(results.map((r) => r.stdout.trim())).toEqual(Array(12).fill(stored))
    expect(stored).toMatch(/^candidate-\d+$/)
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(readdirSync(dir)).toEqual(['secret'])
  })
})
