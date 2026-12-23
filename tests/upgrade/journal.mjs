#!/usr/bin/env node
// Every release's list of schema migrations must be a prefix of the target's, entry for entry (name, time) and file for file
// (same SQL): the migrator decides what is still to run by the TIME of the last one applied, so a migration renamed, regenerated
// or re-dated between releases would be skipped or applied twice on somebody's database.
//   node tests/upgrade/journal.mjs <target ref> [<tag> ...]      (default: every v*.*.* tag)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { repo } from './lib.mjs'

const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 28 })
const [target, ...tagsArg] = process.argv.slice(2)
const tags = tagsArg.length ? tagsArg : git('tag', '--list', 'v*.*.*').split('\n').filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
const read = (ref) => {
  const j = JSON.parse(git('show', `${ref}:drizzle/meta/_journal.json`))
  return j.entries.map((e) => ({ idx: e.idx, tag: e.tag, when: e.when, sha: createHash('sha256').update(git('show', `${ref}:drizzle/${e.tag}.sql`)).digest('hex').slice(0, 12) }))
}
const want = read(target)
let bad = 0
for (const t of tags) {
  const have = read(t)
  const problems = []
  have.forEach((e, i) => {
    const w = want[i]
    if (!w) problems.push(`#${i} ${e.tag}: the target has no such migration`)
    else if (w.tag !== e.tag || w.when !== e.when) problems.push(`#${i}: ${e.tag}@${e.when} here, ${w.tag}@${w.when} in the target`)
    else if (w.sha !== e.sha) problems.push(`#${i} ${e.tag}: the SQL file differs`)
  })
  if (problems.length) bad++
  console.log(`${t}: ${have.length} migrations${problems.length ? ' — ' + problems.join('; ') : ', a prefix of the target'}`)
}
// An entry dated before the one before it is skipped by the migrator on a database that already has the later one. Harmless only
// if no release ever ended between the two (0011_stories is dated before 0010: v0.7.0 has 10 migrations, v0.8.0 has 12).
const lengths = new Set(tags.map((t) => read(t).length))
want.forEach((e, i) => {
  if (!i || e.when > want[i - 1].when) return
  const split = lengths.has(i)
  console.log(`${e.tag} is dated before ${want[i - 1].tag}: ${split ? 'A RELEASE ENDS BETWEEN THEM, so a database could skip it' : 'no release ends between them (they always arrived together), harmless'}`)
  if (split) bad++
})
process.exit(bad ? 1 : 0)
