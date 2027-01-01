// Every end-to-end script is run by something, or is named in tests/e2e/README.md with how to run it by hand.
import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const HELPERS = new Set(['lib.mjs', 'model-stub.mjs', 'no-tour.mjs'])
const runners = ['tests/run-all.sh', '.github/workflows/ci.yml', 'tests/ui/checks.mjs', 'tests/e2e/README.md', 'package.json'].map((f) => readFileSync(f, 'utf8')).join('\n')

it('no end-to-end script is forgotten', () => {
  const forgotten = readdirSync('tests/e2e').filter((f) => f.endsWith('.mjs') && !HELPERS.has(f) && !runners.includes(f))
  expect(forgotten).toEqual([])
})
