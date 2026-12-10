import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

// landing/site/version.json is what "Check for updates" reads. It is generated from CHANGELOG.md; when a release is prepared and
// it is stale, this fails and says how to regenerate it (node scripts/gen-version-json.mjs).
describe('the website\'s version.json', () => {
  it('matches the newest released version in CHANGELOG.md', () => {
    expect(() => execFileSync('node', ['scripts/gen-version-json.mjs', '--check'], { stdio: 'pipe' })).not.toThrow()
  })
})
