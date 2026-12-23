// Writes landing/site/version.json, the file the app's "Check for updates" reads: the newest RELEASED version and its date,
// taken from CHANGELOG.md (the "Unreleased" section is not a release). Run it with the changelog page when a release is prepared:
//   node scripts/gen-version-json.mjs          writes the file
//   node scripts/gen-version-json.mjs --check  exits 1 when it differs
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseChangelog } from './gen-landing-changelog.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'landing/site/version.json')
const latest = parseChangelog(readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))[0]
if (!latest) throw new Error('CHANGELOG.md has no released version')
const text = JSON.stringify({ version: latest.version, released: latest.date, notes: `https://folkbranch.com/changelog/#v${latest.version.replace(/\./g, '-')}` }, null, 2) + '\n'
if (process.argv.includes('--check')) {
  let now = ''
  try { now = readFileSync(file, 'utf8') } catch { /* missing */ }
  if (now !== text) { console.error('landing/site/version.json is out of date. Run: node scripts/gen-version-json.mjs'); process.exit(1) }
  console.log('version.json matches CHANGELOG.md.')
} else { writeFileSync(file, text); console.log(`Wrote version.json: ${latest.version}`) }
